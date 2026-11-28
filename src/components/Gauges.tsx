import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { darkColors, fontSizes } from '../theme';

interface CircularRingProps {
  size: number;
  strokeWidth?: number;
  percent: number;
  color: string;
  trackColor: string;
  centerText: string;
  subLabel?: string;
  centerFontSize?: number;
  subFontSize?: number;
  textColor: string;
  subTextColor?: string;
}

/**
 * Pure React Native 360° circular progress ring (zero native SVG dependency).
 * Renders crisp ring track + filled arc rotated from 12 o'clock clockwise.
 */
export function CircularRing({
  size,
  strokeWidth = 6,
  percent,
  color,
  trackColor,
  centerText,
  subLabel,
  centerFontSize = fontSizes.xs,
  subFontSize = fontSizes.micro,
  textColor,
  subTextColor = darkColors.textMuted,
}: CircularRingProps) {
  const clamped = Math.min(100, Math.max(0, percent));
  const half = size / 2;

  // Right half covers 0% -> 50% (0deg -> 180deg)
  const rightDeg = clamped <= 50 ? (clamped / 50) * 180 - 180 : 0;
  // Left half covers 50% -> 100% (0deg -> 180deg)
  const leftDeg = clamped > 50 ? ((clamped - 50) / 50) * 180 - 180 : -180;

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      {/* Base track ring */}
      <View
        style={{
          position: 'absolute',
          width: size,
          height: size,
          borderRadius: half,
          borderWidth: strokeWidth,
          borderColor: trackColor,
        }}
      />

      {/* Right half clip */}
      {clamped > 0 && (
        <View
          style={{
            position: 'absolute',
            top: 0,
            right: 0,
            width: half,
            height: size,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              width: size,
              height: size,
              position: 'absolute',
              left: -half,
              top: 0,
              transform: [{ rotate: `${rightDeg}deg` }],
            }}
          >
            <View
              style={{
                position: 'absolute',
                right: 0,
                top: 0,
                width: half,
                height: size,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  width: size,
                  height: size,
                  borderRadius: half,
                  borderWidth: strokeWidth,
                  borderColor: color,
                  position: 'absolute',
                  left: -half,
                  top: 0,
                }}
              />
            </View>
          </View>
        </View>
      )}

      {/* Left half clip */}
      {clamped > 50 && (
        <View
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            width: half,
            height: size,
            overflow: 'hidden',
          }}
        >
          <View
            style={{
              width: size,
              height: size,
              position: 'absolute',
              left: 0,
              top: 0,
              transform: [{ rotate: `${leftDeg}deg` }],
            }}
          >
            <View
              style={{
                position: 'absolute',
                left: 0,
                top: 0,
                width: half,
                height: size,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  width: size,
                  height: size,
                  borderRadius: half,
                  borderWidth: strokeWidth,
                  borderColor: color,
                  position: 'absolute',
                  left: 0,
                  top: 0,
                }}
              />
            </View>
          </View>
        </View>
      )}

      {/* Center Content */}
      <View style={local.center}>
        <Text
          style={{
            fontSize: centerFontSize,
            color: textColor,
            fontFamily: 'PlusJakartaSans-Medium', includeFontPadding: false,
            fontVariant: ['tabular-nums'],
            lineHeight: centerFontSize + 1,
          }}
          numberOfLines={1}
        >
          {centerText}
        </Text>
        {subLabel ? (
          <Text
            style={{
              fontSize: subFontSize,
              color: subTextColor,
              fontFamily: 'PlusJakartaSans-Bold', includeFontPadding: false,
              lineHeight: subFontSize + 1.5,
              marginTop: 2,
            }}
            numberOfLines={1}
          >
            {subLabel}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

interface SemiCircleArcProps {
  width: number;
  strokeWidth?: number;
  percent: number;
  color: string;
  trackColor: string;
  centerText: string;
  textColor: string;
  fontSize?: number;
}

/**
 * Pure React Native 180° semi-circular arc gauge (matches mikman-app CPU gauge).
 */
export function SemiCircleArc({
  width,
  strokeWidth = 9,
  percent,
  color,
  trackColor,
  centerText,
  textColor,
  fontSize = fontSizes['2xl'],
}: SemiCircleArcProps) {
  const clamped = Math.min(100, Math.max(0, percent));
  const height = width / 2;
  const radius = width / 2;
  // Rotate from -180deg (0%) to 0deg (100%)
  const deg = (clamped / 100) * 180 - 180;

  return (
    <View style={{ width, height: height + 6, alignItems: 'center', justifyContent: 'flex-end' }}>
      {/* Clipped top half container */}
      <View style={{ width, height, overflow: 'hidden', position: 'absolute', top: 0, left: 0 }}>
        {/* Track semi-circle */}
        <View
          style={{
            width,
            height: width,
            borderRadius: radius,
            borderWidth: strokeWidth,
            borderColor: trackColor,
          }}
        />
        {/* Filled arc rotated inside top half */}
        {clamped > 0 && (
          <View
            style={{
              position: 'absolute',
              top: 0,
              left: 0,
              width,
              height: width,
              transform: [{ rotate: `${deg}deg` }],
            }}
          >
            <View style={{ width, height, overflow: 'hidden' }}>
              <View
                style={{
                  width,
                  height: width,
                  borderRadius: radius,
                  borderWidth: strokeWidth,
                  borderColor: color,
                }}
              />
            </View>
          </View>
        )}
      </View>

      {/* Value centered at bottom of arc */}
      <Text
        style={{
          fontSize,
          color: textColor,
          fontFamily: 'PlusJakartaSans-SemiBold', includeFontPadding: false,
          fontVariant: ['tabular-nums'],
        }}
      >
        {centerText}
      </Text>
    </View>
  );
}

interface PieSlice {
  value: number;
  color: string;
}

interface SegmentedPieProps {
  size: number;
  slices: PieSlice[];
  trackColor: string;
  innerBgColor: string;
  centerText: string;
  subLabel?: string;
  centerFontSize?: number;
  subFontSize?: number;
  textColor: string;
  subTextColor?: string;
  /** Inner cutout ratio (0.58 gives a bold pie/donut with room for the total count). */
  innerRatio?: number;
}

/**
 * Pure React Native multi-slice pie/donut chart (zero SVG dependency).
 * Renders clockwise slices from 12 o'clock with a center count label.
 */
export function SegmentedPie({
  size,
  slices,
  trackColor,
  innerBgColor,
  centerText,
  subLabel,
  centerFontSize = fontSizes['2xs'],
  subFontSize = fontSizes.micro,
  textColor,
  subTextColor = darkColors.textMuted,
  innerRatio = 0.78,
}: SegmentedPieProps) {
  const evenSize = Math.round(size / 2) * 2;
  const half = evenSize / 2;
  const innerSize = Math.round((evenSize * innerRatio) / 2) * 2;
  const strokeWidth = Math.max(2, (evenSize - innerSize) / 2);
  const midRadius = (evenSize + innerSize) / 4;

  const nonZero = slices
    .map((s) => ({ value: Math.max(0, s.value), color: s.color }))
    .filter((s) => s.value > 0);
  const total = nonZero.reduce((sum, s) => sum + s.value, 0);

  // Single 100% slice renders as a seamless solid ring with zero seams
  const fullCircleColor = nonZero.length === 1 && total > 0 ? nonZero[0].color : null;

  // Apple-ring style rounded end-caps + crisp uniform gap between slices
  const capHalfDeg = ((strokeWidth / 2) / midRadius) * (180 / Math.PI);
  const gapDeg = 6; // clean visible separator gap between rounded ends
  const insetDeg = capHalfDeg + gapDeg / 2;

  const wedges: Array<{ startDeg: number; sweepDeg: number; color: string }> = [];
  const caps: Array<{ deg: number; color: string }> = [];

  if (!fullCircleColor && total > 0) {
    let cursor = 0;
    nonZero.forEach((s, idx) => {
      const isLast = idx === nonZero.length - 1;
      const rawSweep = isLast ? Math.max(0, 360 - cursor) : (s.value / total) * 360;

      if (rawSweep <= insetDeg * 2 + 1) {
        // Tiny slice: render a single crisp rounded dot at its midpoint
        caps.push({ deg: cursor + rawSweep / 2, color: s.color });
      } else {
        const arcStart = cursor + insetDeg;
        const arcEnd = cursor + rawSweep - insetDeg;
        const arcSweep = arcEnd - arcStart;

        if (arcSweep <= 180) {
          wedges.push({ startDeg: arcStart, sweepDeg: arcSweep, color: s.color });
        } else {
          wedges.push({ startDeg: arcStart, sweepDeg: 180, color: s.color });
          const overlap = 2;
          wedges.push({
            startDeg: arcStart + 180 - overlap,
            sweepDeg: Math.min(180, arcSweep - 180 + overlap),
            color: s.color,
          });
        }

        // Smooth rounded Apple-ring caps at both ends of the segment
        caps.push({ deg: arcStart, color: s.color });
        caps.push({ deg: arcEnd, color: s.color });
      }

      cursor += rawSweep;
    });
  }

  return (
    <View style={{ width: evenSize, height: evenSize, alignItems: 'center', justifyContent: 'center' }}>
      {/* Base ring track */}
      <View
        style={{
          position: 'absolute',
          width: evenSize,
          height: evenSize,
          borderRadius: half,
          backgroundColor: fullCircleColor || trackColor,
          overflow: 'hidden',
        }}
      >
        {wedges.map((w, idx) => (
          <View
            key={`w_${idx}`}
            style={{
              position: 'absolute',
              width: evenSize,
              height: evenSize,
              transform: [{ rotate: `${w.startDeg}deg` }],
            }}
          >
            <View
              style={{
                position: 'absolute',
                top: 0,
                right: 0,
                width: half,
                height: evenSize,
                overflow: 'hidden',
              }}
            >
              <View
                style={{
                  position: 'absolute',
                  top: 0,
                  left: -half,
                  width: evenSize,
                  height: evenSize,
                  transform: [{ rotate: `${w.sweepDeg - 180}deg` }],
                }}
              >
                <View
                  style={{
                    position: 'absolute',
                    top: 0,
                    right: 0,
                    width: half,
                    height: evenSize,
                    backgroundColor: w.color,
                  }}
                />
              </View>
            </View>
          </View>
        ))}
      </View>

      {/* Inner cutout */}
      <View
        style={{
          position: 'absolute',
          width: innerSize,
          height: innerSize,
          borderRadius: innerSize / 2,
          backgroundColor: innerBgColor,
        }}
      />

      {/* Smooth rounded end-caps (rendered above inner cutout so caps sit flush on ring track) */}
      {caps.map((c, idx) => (
        <View
          key={`c_${idx}`}
          pointerEvents="none"
          style={{
            position: 'absolute',
            width: evenSize,
            height: evenSize,
            transform: [{ rotate: `${c.deg}deg` }],
          }}
        >
          <View
            style={{
              position: 'absolute',
              top: 0,
              left: half - strokeWidth / 2,
              width: strokeWidth,
              height: strokeWidth,
              borderRadius: strokeWidth / 2,
              backgroundColor: c.color,
            }}
          />
        </View>
      ))}

      {/* Center total count */}
      <View
        style={{
          width: innerSize,
          height: innerSize,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <Text
          style={{
            fontSize: centerFontSize,
            color: textColor,
            fontFamily: 'PlusJakartaSans-Medium',
            includeFontPadding: false,
            fontVariant: ['tabular-nums'],
            lineHeight: centerFontSize + 1,
          }}
          numberOfLines={1}
        >
          {centerText}
        </Text>
        {subLabel ? (
          <Text
            style={{
              fontSize: subFontSize,
              color: subTextColor,
              fontFamily: 'PlusJakartaSans-Regular',
              includeFontPadding: false,
              textTransform: 'uppercase',
              letterSpacing: 0.2,
              marginTop: 1,
            }}
            numberOfLines={1}
          >
            {subLabel}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const local = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
});
