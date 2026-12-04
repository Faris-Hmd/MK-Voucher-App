package com.faris.mikman.lan

import android.content.Context
import android.net.ConnectivityManager
import android.net.Network
import android.net.NetworkCapabilities
import android.net.Uri
import android.net.wifi.WifiManager
import android.os.Build
import com.google.mlkit.vision.common.InputImage
import com.google.mlkit.vision.text.TextRecognition
import com.google.mlkit.vision.text.latin.TextRecognizerOptions
import expo.modules.kotlin.Promise
import expo.modules.kotlin.exception.Exceptions
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition
import java.io.BufferedInputStream
import java.io.BufferedOutputStream
import java.io.ByteArrayOutputStream
import java.io.EOFException
import java.io.File
import java.io.InputStream
import java.io.OutputStream
import java.net.DatagramPacket
import java.net.DatagramSocket
import java.net.Inet4Address
import java.net.InetAddress
import java.net.InetSocketAddress
import java.net.NetworkInterface
import java.net.Socket
import java.net.SocketTimeoutException
import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.ExecutorService
import java.util.concurrent.Executors

private const val MNDP_PORT = 5678
private const val MAX_WORD_LENGTH = 1024 * 1024 // 1 MB safety cap for RouterOS API words

class MikrotikLanModule : Module() {
  private val executor: ExecutorService = Executors.newFixedThreadPool(4)

  private val context: Context
    get() = appContext.reactContext ?: throw Exceptions.ReactContextLost()

  private val connectivityManager: ConnectivityManager
    get() = context.getSystemService(Context.CONNECTIVITY_SERVICE) as ConnectivityManager

  private val wifiManager: WifiManager?
    get() = context.applicationContext.getSystemService(Context.WIFI_SERVICE) as? WifiManager

  override fun definition() = ModuleDefinition {
    Name("MikrotikLan")

    OnDestroy {
      executor.shutdownNow()
    }

    AsyncFunction("discoverRoutersAsync") { durationMs: Int, promise: Promise ->
      val clampedDuration = durationMs.coerceIn(1000, 10000)
      executor.execute {
        try {
          val devices = discoverMndpDevices(clampedDuration)
          promise.resolve(devices)
        } catch (e: Exception) {
          promise.reject("MNDP_ERROR", e.message ?: "MNDP discovery failed", e)
        }
      }
    }

    AsyncFunction("getLanInfoAsync") {
      return@AsyncFunction getLanInfo()
    }

    AsyncFunction("bindToLanNetworkAsync") {
      return@AsyncFunction bindToLanNetwork()
    }

    AsyncFunction("unbindNetworkAsync") {
      return@AsyncFunction unbindNetwork()
    }

    AsyncFunction("probeRouterApiAsync") { ip: String, port: Int, timeoutMs: Int, promise: Promise ->
      val clampedTimeout = timeoutMs.coerceIn(500, 10000)
      executor.execute {
        try {
          val reachable = probeTcpPort(ip, port, clampedTimeout)
          promise.resolve(reachable)
        } catch (_: Exception) {
          promise.resolve(false)
        }
      }
    }

    AsyncFunction("routerApiExecAsync") {
        ip: String,
        port: Int,
        username: String,
        password: String,
        commands: List<List<String>>,
        timeoutMs: Int,
        promise: Promise ->
      val clampedTimeout = timeoutMs.coerceIn(2000, 30000)
      executor.execute {
        try {
          val results = executeRouterApiCommands(ip, port, username, password, commands, clampedTimeout)
          promise.resolve(results)
        } catch (e: RouterApiException) {
          promise.reject(e.code, e.message ?: "RouterOS API error", e)
        } catch (e: Exception) {
          promise.reject("UNREACHABLE", e.message ?: "Cannot reach RouterOS API", e)
        }
      }
    }

    AsyncFunction("recognizeTextAsync") { imageUri: String, promise: Promise ->
      var recognizer: com.google.mlkit.vision.text.TextRecognizer? = null
      try {
        val uri = if (imageUri.startsWith("/")) {
          Uri.fromFile(File(imageUri))
        } else {
          Uri.parse(imageUri)
        }
        val image = InputImage.fromFilePath(context, uri)
        val client = TextRecognition.getClient(TextRecognizerOptions.DEFAULT_OPTIONS)
        recognizer = client
        client.process(image)
          .addOnSuccessListener { visionText ->
            val lines = mutableListOf<String>()
            for (block in visionText.textBlocks) {
              for (line in block.lines) {
                val trimmed = line.text.trim()
                if (trimmed.isNotEmpty()) {
                  lines.add(trimmed)
                }
              }
            }
            client.close()
            promise.resolve(
              mapOf(
                "fullText" to visionText.text,
                "lines" to lines
              )
            )
          }
          .addOnFailureListener { e ->
            client.close()
            promise.reject("OCR_ERROR", e.message ?: "Text recognition failed", e)
          }
          .addOnCanceledListener {
            client.close()
            promise.reject("OCR_CANCELED", "Text recognition canceled", null)
          }
      } catch (e: Exception) {
        try { recognizer?.close() } catch (_: Exception) {}
        promise.reject("OCR_ERROR", e.message ?: "Failed to load image for OCR", e)
      }
    }
  }

  private fun discoverMndpDevices(durationMs: Int): List<Map<String, Any?>> {
    val found = LinkedHashMap<String, MutableMap<String, Any?>>()
    var multicastLock: WifiManager.MulticastLock? = null
    var socket: DatagramSocket? = null

    try {
      try {
        multicastLock = wifiManager?.createMulticastLock("mikman-mndp")?.apply {
          setReferenceCounted(false)
          acquire()
        }
      } catch (_: Exception) {
        // Continue even if multicast lock isn't available (e.g. Ethernet)
      }

      socket = run {
        var boundSocket: DatagramSocket? = null
        try {
          boundSocket = DatagramSocket(null).apply {
            reuseAddress = true
            broadcast = true
            bind(InetSocketAddress(MNDP_PORT))
          }
          boundSocket
        } catch (_: Exception) {
          try { boundSocket?.close() } catch (_: Exception) {}
          DatagramSocket().apply {
            reuseAddress = true
            broadcast = true
          }
        }
      }

      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.LOLLIPOP_MR1) {
        try {
          findPreferredLanNetwork()?.first?.bindSocket(socket)
        } catch (_: Exception) {
          // Best-effort LAN binding
        }
      }

      sendMndpProbes(socket)

      val startTime = System.currentTimeMillis()
      val deadline = startTime + durationMs
      var secondProbeSent = false
      val buffer = ByteArray(4096)

      while (true) {
        val now = System.currentTimeMillis()
        val remaining = deadline - now
        if (remaining <= 0) break

        if (!secondProbeSent && now - startTime >= durationMs / 2) {
          secondProbeSent = true
          sendMndpProbes(socket)
        }

        try {
          socket.soTimeout = remaining.coerceAtMost(350).toInt()
          val packet = DatagramPacket(buffer, buffer.size)
          socket.receive(packet)

          // Ignore our own 4-byte discovery probes or malformed tiny packets
          if (packet.length <= 4) continue

          val parsed = parseMndpPacket(packet.data, packet.length, packet.address?.hostAddress)
          if (parsed != null) {
            val key = (parsed["mac"] as? String)?.takeIf { it.isNotEmpty() }
              ?: (parsed["ip"] as? String)?.takeIf { it.isNotEmpty() }
              ?: continue

            val existing = found[key]
            if (existing == null) {
              found[key] = parsed.toMutableMap()
            } else {
              for ((k, v) in parsed) {
                if (v != null && (existing[k] == null || existing[k] == "")) {
                  existing[k] = v
                }
              }
            }
          }
        } catch (_: SocketTimeoutException) {
          // Normal poll timeout
        } catch (_: Exception) {
          // Ignore malformed packet
        }
      }
    } finally {
      try {
        socket?.close()
      } catch (_: Exception) {
      }
      try {
        if (multicastLock?.isHeld == true) {
          multicastLock.release()
        }
      } catch (_: Exception) {
      }
    }

    return found.values.toList()
  }

  private fun sendMndpProbes(socket: DatagramSocket) {
    val probe = byteArrayOf(0, 0, 0, 0)
    val targets = LinkedHashSet<InetAddress>()

    try {
      targets.add(InetAddress.getByName("255.255.255.255"))
    } catch (_: Exception) {
    }

    try {
      val interfaces = NetworkInterface.getNetworkInterfaces()
      while (interfaces != null && interfaces.hasMoreElements()) {
        val iface = interfaces.nextElement()
        if (!iface.isUp || iface.isLoopback) continue
        for (ifaceAddr in iface.interfaceAddresses) {
          val bcast = ifaceAddr.broadcast
          if (bcast is Inet4Address) {
            targets.add(bcast)
          }
        }
      }
    } catch (_: Exception) {
    }

    for (addr in targets) {
      try {
        socket.send(DatagramPacket(probe, probe.size, addr, MNDP_PORT))
      } catch (_: Exception) {
      }
    }
  }

  private fun parseMndpPacket(data: ByteArray, length: Int, senderIp: String?): Map<String, Any?>? {
    if (length < 8) return null

    var mac: String? = null
    var identity: String? = null
    var version: String? = null
    var platform: String? = null
    var uptime: Long? = null
    var softwareId: String? = null
    var board: String? = null
    var interfaceName: String? = null
    var tlvIp: String? = null

    var offset = 4 // Skip 4-byte MNDP header
    var validTlvs = 0

    while (offset + 4 <= length) {
      val type = ((data[offset].toInt() and 0xFF) shl 8) or (data[offset + 1].toInt() and 0xFF)
      val tlvLen = ((data[offset + 2].toInt() and 0xFF) shl 8) or (data[offset + 3].toInt() and 0xFF)
      offset += 4

      if (tlvLen < 0 || offset + tlvLen > length) break
      validTlvs++

      when (type) {
        1 -> { // MAC Address (6 bytes)
          if (tlvLen == 6) {
            mac = (0 until 6).joinToString(":") { i ->
              "%02X".format(data[offset + i].toInt() and 0xFF)
            }
          }
        }
        5 -> { // Identity
          identity = String(data, offset, tlvLen, StandardCharsets.UTF_8).trim()
        }
        7 -> { // Version
          version = String(data, offset, tlvLen, StandardCharsets.UTF_8).trim()
        }
        8 -> { // Platform
          platform = String(data, offset, tlvLen, StandardCharsets.UTF_8).trim()
        }
        10 -> { // Uptime (4-byte little-endian unsigned int)
          if (tlvLen == 4) {
            uptime = (data[offset].toLong() and 0xFF) or
              ((data[offset + 1].toLong() and 0xFF) shl 8) or
              ((data[offset + 2].toLong() and 0xFF) shl 16) or
              ((data[offset + 3].toLong() and 0xFF) shl 24)
          }
        }
        11 -> { // Software ID
          softwareId = String(data, offset, tlvLen, StandardCharsets.UTF_8).trim()
        }
        12 -> { // Board Name
          board = String(data, offset, tlvLen, StandardCharsets.UTF_8).trim()
        }
        16 -> { // Interface Name
          interfaceName = String(data, offset, tlvLen, StandardCharsets.UTF_8).trim()
        }
        17 -> { // IPv4 Address (4 bytes)
          if (tlvLen == 4) {
            val ipCandidate = (0 until 4).joinToString(".") { i ->
              (data[offset + i].toInt() and 0xFF).toString()
            }
            if (ipCandidate != "0.0.0.0") {
              tlvIp = ipCandidate
            }
          }
        }
      }

      offset += tlvLen
    }

    if (validTlvs == 0) return null

    val resolvedIp = tlvIp
      ?: senderIp?.takeIf { it.isNotEmpty() && it != "0.0.0.0" && !it.contains(":") }

    if (mac == null && resolvedIp == null) return null

    return mapOf(
      "ip" to (resolvedIp ?: ""),
      "mac" to (mac ?: ""),
      "identity" to (identity ?: "MikroTik"),
      "version" to (version ?: ""),
      "platform" to (platform ?: "MikroTik"),
      "board" to (board ?: ""),
      "softwareId" to (softwareId ?: ""),
      "interfaceName" to (interfaceName ?: ""),
      "uptime" to uptime,
      "source" to "mndp"
    )
  }

  private fun findPreferredLanNetwork(): Pair<Network, String>? {
    val cm = connectivityManager
    var wifiNetwork: Network? = null

    fun isNonVpn(caps: NetworkCapabilities?): Boolean {
      if (caps == null) return false
      if (caps.hasTransport(NetworkCapabilities.TRANSPORT_VPN)) return false
      if (!caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_NOT_VPN)) return false
      return true
    }

    @Suppress("DEPRECATION")
    val networks = cm.allNetworks
    for (network in networks) {
      val caps = cm.getNetworkCapabilities(network) ?: continue
      if (!isNonVpn(caps)) continue
      if (caps.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET)) {
        return Pair(network, "ethernet")
      }
      if (caps.hasTransport(NetworkCapabilities.TRANSPORT_WIFI)) {
        wifiNetwork = network
      }
    }

    if (wifiNetwork != null) {
      return Pair(wifiNetwork, "wifi")
    }

    val active = cm.activeNetwork
    if (active != null) {
      val caps = cm.getNetworkCapabilities(active)
      if (isNonVpn(caps)) {
        if (caps?.hasTransport(NetworkCapabilities.TRANSPORT_ETHERNET) == true) {
          return Pair(active, "ethernet")
        }
        if (caps?.hasTransport(NetworkCapabilities.TRANSPORT_WIFI) == true) {
          return Pair(active, "wifi")
        }
      }
    }

    return null
  }

  private fun getLanInfo(): Map<String, Any?> {
    var gatewayIp: String? = null
    var localIp: String? = null
    var transport = "none"

    try {
      val found = findPreferredLanNetwork()
      if (found != null) {
        val (network, type) = found
        transport = type
        val linkProps = connectivityManager.getLinkProperties(network)
        if (linkProps != null) {
          for (route in linkProps.routes) {
            val gw = route.gateway
            if (route.isDefaultRoute && gw is Inet4Address && !gw.isAnyLocalAddress) {
              gatewayIp = gw.hostAddress
              break
            }
          }
          for (la in linkProps.linkAddresses) {
            val addr = la.address
            if (addr is Inet4Address && !addr.isLoopbackAddress) {
              localIp = addr.hostAddress
              break
            }
          }
        }
      }

      // Fallback for Wi-Fi gateway via DhcpInfo
      if (gatewayIp == null && transport == "wifi") {
        @Suppress("DEPRECATION")
        val dhcp = wifiManager?.dhcpInfo
        if (dhcp != null && dhcp.gateway != 0) {
          gatewayIp = intToIpv4(dhcp.gateway)
        }
        if (localIp == null && dhcp != null && dhcp.ipAddress != 0) {
          localIp = intToIpv4(dhcp.ipAddress)
        }
      }
    } catch (_: Exception) {
    }

    return mapOf(
      "gatewayIp" to (gatewayIp ?: ""),
      "localIp" to (localIp ?: ""),
      "transport" to transport
    )
  }

  private fun intToIpv4(ipInt: Int): String {
    return "${ipInt and 0xFF}.${(ipInt shr 8) and 0xFF}.${(ipInt shr 16) and 0xFF}.${(ipInt shr 24) and 0xFF}"
  }

  private fun bindToLanNetwork(): Boolean {
    return try {
      val found = findPreferredLanNetwork() ?: return false
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        connectivityManager.bindProcessToNetwork(found.first)
      } else {
        true
      }
    } catch (_: Exception) {
      false
    }
  }

  private fun unbindNetwork(): Boolean {
    return try {
      if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.M) {
        connectivityManager.bindProcessToNetwork(null)
      } else {
        true
      }
    } catch (_: Exception) {
      false
    }
  }

  // ─── RouterOS Native Binary API (TCP port 8728) ───

  private class RouterApiException(val code: String, message: String) : Exception(message)

  private fun createLanSocket(): Socket {
    val preferred = findPreferredLanNetwork()?.first
    return try {
      preferred?.socketFactory?.createSocket() ?: Socket()
    } catch (_: Exception) {
      Socket()
    }
  }

  private fun probeTcpPort(ip: String, port: Int, timeoutMs: Int): Boolean {
    var socket: Socket? = null
    return try {
      socket = createLanSocket()
      socket.connect(InetSocketAddress(ip, port), timeoutMs)
      true
    } catch (_: Exception) {
      false
    } finally {
      try {
        socket?.close()
      } catch (_: Exception) {
      }
    }
  }

  private fun executeRouterApiCommands(
    ip: String,
    port: Int,
    username: String,
    password: String,
    commands: List<List<String>>,
    timeoutMs: Int
  ): List<Map<String, Any?>> {
    var socket: Socket? = null
    try {
      socket = createLanSocket()
      try {
        socket.connect(InetSocketAddress(ip, port), timeoutMs.coerceAtMost(6000))
      } catch (e: Exception) {
        throw RouterApiException(
          "UNREACHABLE",
          "Cannot connect to $ip:$port (${e.message ?: "connection failed"})"
        )
      }
      socket.soTimeout = timeoutMs

      val input = BufferedInputStream(socket.getInputStream())
      val output = BufferedOutputStream(socket.getOutputStream())

      // Authenticate (RouterOS v6.43+ & v7 plaintext login, with legacy MD5 challenge fallback)
      writeSentence(output, listOf("/login", "=name=$username", "=password=$password"))
      val loginReply = readCommandReply(input)
      if (loginReply.trapMessage != null) {
        throw RouterApiException("AUTH_FAILED", loginReply.trapMessage)
      }

      // Legacy RouterOS (< 6.43) challenge-response fallback if `ret` hex challenge returned
      val challenge = loginReply.ret
      if (!challenge.isNullOrEmpty()) {
        val md5Hex = computeLegacyLoginHash(password, challenge)
        writeSentence(output, listOf("/login", "=name=$username", "=response=00$md5Hex"))
        val challengeReply = readCommandReply(input)
        if (challengeReply.trapMessage != null) {
          throw RouterApiException("AUTH_FAILED", challengeReply.trapMessage)
        }
      }

      val results = mutableListOf<Map<String, Any?>>()
      for (cmd in commands) {
        if (cmd.isEmpty()) continue
        writeSentence(output, cmd)
        val reply = readCommandReply(input)
        if (reply.trapMessage != null) {
          throw RouterApiException("TRAP", reply.trapMessage)
        }
        results.add(
          mapOf(
            "rows" to reply.rows,
            "ret" to reply.ret
          )
        )
      }

      return results
    } catch (e: RouterApiException) {
      throw e
    } catch (e: SocketTimeoutException) {
      throw RouterApiException("TIMEOUT", "RouterOS API timed out waiting for response.")
    } catch (e: Exception) {
      throw RouterApiException("UNREACHABLE", e.message ?: "RouterOS API communication failed.")
    } finally {
      try {
        socket?.close()
      } catch (_: Exception) {
      }
    }
  }

  private data class ApiCommandReply(
    val rows: List<Map<String, String>>,
    val ret: String?,
    val trapMessage: String?
  )

  private fun writeSentence(output: OutputStream, words: List<String>) {
    for (word in words) {
      val bytes = word.toByteArray(StandardCharsets.UTF_8)
      writeWordLength(output, bytes.size)
      output.write(bytes)
    }
    output.write(0)
    output.flush()
  }

  private fun writeWordLength(output: OutputStream, len: Int) {
    when {
      len < 0x80 -> {
        output.write(len)
      }
      len < 0x4000 -> {
        val v = len or 0x8000
        output.write((v shr 8) and 0xFF)
        output.write(v and 0xFF)
      }
      len < 0x200000 -> {
        val v = len or 0xC00000
        output.write((v shr 16) and 0xFF)
        output.write((v shr 8) and 0xFF)
        output.write(v and 0xFF)
      }
      len < 0x10000000 -> {
        val v = len or 0xE0000000.toInt()
        output.write((v shr 24) and 0xFF)
        output.write((v shr 16) and 0xFF)
        output.write((v shr 8) and 0xFF)
        output.write(v and 0xFF)
      }
      else -> {
        output.write(0xF0)
        output.write((len shr 24) and 0xFF)
        output.write((len shr 16) and 0xFF)
        output.write((len shr 8) and 0xFF)
        output.write(len and 0xFF)
      }
    }
  }

  private fun readExactByte(input: InputStream): Int {
    val b = input.read()
    if (b < 0) throw EOFException("Router closed API connection")
    return b
  }

  private fun readWordLength(input: InputStream): Int {
    val b0 = readExactByte(input)
    if ((b0 and 0x80) == 0) return b0
    if ((b0 and 0xC0) == 0x80) {
      val b1 = readExactByte(input)
      return ((b0 and 0x3F) shl 8) or b1
    }
    if ((b0 and 0xE0) == 0xC0) {
      val b1 = readExactByte(input)
      val b2 = readExactByte(input)
      return ((b0 and 0x1F) shl 16) or (b1 shl 8) or b2
    }
    if ((b0 and 0xF0) == 0xE0) {
      val b1 = readExactByte(input)
      val b2 = readExactByte(input)
      val b3 = readExactByte(input)
      return ((b0 and 0x0F) shl 24) or (b1 shl 16) or (b2 shl 8) or b3
    }
    if (b0 != 0xF0) {
      throw RouterApiException("PROTOCOL_ERROR", "Invalid RouterOS API word length prefix: 0x${b0.toString(16)}")
    }
    val b1 = readExactByte(input)
    val b2 = readExactByte(input)
    val b3 = readExactByte(input)
    val b4 = readExactByte(input)
    if ((b1 and 0x80) != 0) {
      throw RouterApiException("PROTOCOL_ERROR", "RouterOS API word length overflow")
    }
    return (b1 shl 24) or (b2 shl 16) or (b3 shl 8) or b4
  }

  private fun readSentence(input: InputStream): List<String> {
    val words = mutableListOf<String>()
    while (true) {
      val len = readWordLength(input)
      if (len == 0) break
      if (len < 0 || len > MAX_WORD_LENGTH) {
        throw RouterApiException("PROTOCOL_ERROR", "RouterOS API word length out of bounds: $len")
      }
      val buf = ByteArray(len)
      var offset = 0
      while (offset < len) {
        val n = input.read(buf, offset, len - offset)
        if (n < 0) throw EOFException("Unexpected EOF reading RouterOS API word")
        offset += n
      }
      words.add(String(buf, StandardCharsets.UTF_8))
    }
    return words
  }

  private fun readCommandReply(input: InputStream): ApiCommandReply {
    val rows = mutableListOf<Map<String, String>>()
    var ret: String? = null
    var trapMessage: String? = null

    while (true) {
      val sentence = readSentence(input)
      if (sentence.isEmpty()) continue
      when (sentence[0]) {
        "!re" -> {
          val row = LinkedHashMap<String, String>()
          for (i in 1 until sentence.size) {
            val w = sentence[i]
            if (w.startsWith("=")) {
              val eq = w.indexOf('=', 1)
              if (eq > 1) {
                row[w.substring(1, eq)] = w.substring(eq + 1)
              }
            }
          }
          rows.add(row)
        }
        "!trap" -> {
          var msg = "RouterOS API error"
          for (i in 1 until sentence.size) {
            val w = sentence[i]
            if (w.startsWith("=message=")) {
              msg = w.substring("=message=".length)
            }
          }
          trapMessage = msg
        }
        "!fatal" -> {
          val msg = sentence.drop(1).joinToString(" ").ifEmpty { "Fatal RouterOS API error" }
          throw RouterApiException("FATAL", msg)
        }
        "!done" -> {
          for (i in 1 until sentence.size) {
            val w = sentence[i]
            if (w.startsWith("=ret=")) {
              ret = w.substring("=ret=".length)
            }
          }
          return ApiCommandReply(rows = rows, ret = ret, trapMessage = trapMessage)
        }
      }
    }
  }

  private fun computeLegacyLoginHash(password: String, challengeHex: String): String {
    val challengeBytes = ByteArray(challengeHex.length / 2)
    for (i in challengeBytes.indices) {
      challengeBytes[i] = challengeHex.substring(i * 2, i * 2 + 2).toInt(16).toByte()
    }
    val payload = ByteArrayOutputStream().apply {
      write(0)
      write(password.toByteArray(StandardCharsets.UTF_8))
      write(challengeBytes)
    }.toByteArray()
    val digest = MessageDigest.getInstance("MD5").digest(payload)
    return digest.joinToString("") { "%02x".format(it) }
  }
}
