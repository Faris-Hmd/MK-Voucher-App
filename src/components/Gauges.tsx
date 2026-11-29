import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useTheme } from '../ThemeContext';
import { fontSizes, fonts } from '../theme';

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
  subTextColor,
}: CircularRingProps) {
  const { colors } = useTheme();
  const resolvedSubTextColor = subTextColor ?? colors.textMuted;
  const clamped = Math.min(100, Math.max(0, percent));
  const half = size / 2;

  // Right half covers 0% -> 50% (0deg -> 180deg)
  const rightDeg = clamped <= 50 ? (clamped / 50) * 180 - 180 : 0;
  // Left half covers 50% -> 100% (0deg -> 180deg)
  const leftDeg = clamped > 50 ? ((clamped - 50) / 50) * 180 - 180 : -180;

  return (
    <View style={[s.center, { width: size, height: size }]}>
      {/* Base track ring */}
      <View
        style={[
          s.abs,
          {
            width: size,
            height: size,
            borderRadius: half,
            borderWidth: strokeWidth,
            borderColor: trackColor,
          },
        ]}
      />

      {/* Right half clip */}
      {clamped > 0 && (
        <View style={[s.clipRight, { width: half, height: size }]}>
          <View
            style={[
              s.absTop,
              {
                width: size,
                height: size,
                left: -half,
                transform: [{ rotate: `${rightDeg}deg` }],
              },
            ]}
          >
            <View style={[s.clipRight, { width: half, height: size }]}>
              <View
                style={[
                  s.absTop,
                  {
                    width: size,
                    height: size,
                    borderRadius: half,
                    borderWidth: strokeWidth,
                    borderColor: color,
                    left: -half,
                  },
                ]}
              />
            </View>
          </View>
        </View>
      )}

      {/* Left half clip */}
      {clamped > 50 && (
        <View style={[s.clipLeft, { width: half, height: size }]}>
          <View
            style={[
              s.absTopLeft,
              {
                width: size,
                height: size,
                transform: [{ rotate: `${leftDeg}deg` }],
              },
            ]}
          >
            <View style={[s.clipLeft, { width: half, height: size }]}>
              <View
                style={[
                  s.absTopLeft,
                  {
                    width: size,
                    height: size,
                    borderRadius: half,
                    borderWidth: strokeWidth,
                    borderColor: color,
                  },
                ]}
              />
            </View>
          </View>
        </View>
      )}

      {/* Center Content */}
      <View style={s.center}>
        <Text
          style={[
            s.ringCenterText,
            { fontSize: centerFontSize, color: textColor, lineHeight: centerFontSize + 1 },
          ]}
          numberOfLines={1}
        >
          {centerText}
        </Text>
        {subLabel ? (
          <Text
            style={[
              s.ringSubText,
              { fontSize: subFontSize, color: resolvedSubTextColor, lineHeight: subFontSize + 1.5 },
            ]}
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
    <View style={[s.arcWrap, { width, height: height + 6 }]}>
      {/* Clipped top half container */}
      <View style={[s.clipLeft, { width, height }]}>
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
            style={[
              s.absTopLeft,
              { width, height: width, transform: [{ rotate: `${deg}deg` }] },
            ]}
          >
            <View style={[s.overflowHidden, { width, height }]}>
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
      <Text style={[s.arcText, { fontSize, color: textColor }]}>{centerText}</Text>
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
  subTextColor,
  innerRatio = 0.78,
}: SegmentedPieProps) {
  const { colors } = useTheme();
  const resolvedSubTextColor = subTextColor ?? colors.textMuted;
  const evenSize = Math.round(size / 2) * 2;
  const half = evenSize / 2;
  const innerSize = Math.round((evenSize * innerRatio) / 2) * 2;
  const strokeWidth = Math.max(2, (evenSize - innerSize) / 2);
  const midRadius = (evenSize + innerSize) / 4;

  const nonZero = slices
    .map((sl) => ({ value: Math.max(0, sl.value), color: sl.color }))
    .filter((sl) => sl.value > 0);
  const total = nonZero.reduce((sum, sl) => sum + sl.value, 0);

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
    nonZero.forEach((sl, idx) => {
      const isLast = idx === nonZero.length - 1;
      const rawSweep = isLast ? Math.max(0, 360 - cursor) : (sl.value / total) * 360;

      if (rawSweep <= insetDeg * 2 + 1) {
        // Tiny slice: render a single crisp rounded dot at its midpoint
        caps.push({ deg: cursor + rawSweep / 2, color: sl.color });
      } else {
        const arcStart = cursor + insetDeg;
        const arcEnd = cursor + rawSweep - insetDeg;
        const arcSweep = arcEnd - arcStart;

        if (arcSweep <= 180) {
          wedges.push({ startDeg: arcStart, sweepDeg: arcSweep, color: sl.color });
        } else {
          wedges.push({ startDeg: arcStart, sweepDeg: 180, color: sl.color });
          const overlap = 2;
          wedges.push({
            startDeg: arcStart + 180 - overlap,
            sweepDeg: Math.min(180, arcSweep - 180 + overlap),
            color: sl.color,
          });
        }

        // Smooth rounded Apple-ring caps at both ends of the segment
        caps.push({ deg: arcStart, color: sl.color });
        caps.push({ deg: arcEnd, color: sl.color });
      }

      cursor += rawSweep;
    });
  }

  return (
    <View style={[s.center, { width: evenSize, height: evenSize }]}>
      {/* Base ring track */}
      <View
        style={[
          s.abs,
          s.overflowHidden,
          {
            width: evenSize,
            height: evenSize,
            borderRadius: half,
            backgroundColor: fullCircleColor || trackColor,
          },
        ]}
      >
        {wedges.map((w, idx) => (
          <View
            key={`w_${idx}`}
            style={[
              s.abs,
              {
                width: evenSize,
                height: evenSize,
                transform: [{ rotate: `${w.startDeg}deg` }],
              },
            ]}
          >
            <View style={[s.clipRight, { width: half, height: evenSize }]}>
              <View
                style={[
                  s.absTop,
                  {
                    left: -half,
                    width: evenSize,
                    height: evenSize,
                    transform: [{ rotate: `${w.sweepDeg - 180}deg` }],
                  },
                ]}
              >
                <View
                  style={[
                    s.absTopRight,
                    { width: half, height: evenSize, backgroundColor: w.color },
                  ]}
                />
              </View>
            </View>
          </View>
        ))}
      </View>

      {/* Inner cutout */}
      <View
        style={[
          s.abs,
          {
            width: innerSize,
            height: innerSize,
            borderRadius: innerSize / 2,
            backgroundColor: innerBgColor,
          },
        ]}
      />

      {/* Smooth rounded end-caps (rendered above inner cutout so caps sit flush on ring track) */}
      {caps.map((cap, idx) => (
        <View
          key={`c_${idx}`}
          pointerEvents="none"
          style={[
            s.abs,
            {
              width: evenSize,
              height: evenSize,
              transform: [{ rotate: `${cap.deg}deg` }],
            },
          ]}
        >
          <View
            style={[
              s.absTop,
              {
                left: half - strokeWidth / 2,
                width: strokeWidth,
                height: strokeWidth,
                borderRadius: strokeWidth / 2,
                backgroundColor: cap.color,
              },
            ]}
          />
        </View>
      ))}

      {/* Center total count */}
      <View style={[s.center, { width: innerSize, height: innerSize }]}>
        <Text
          style={[
            s.ringCenterText,
            { fontSize: centerFontSize, color: textColor, lineHeight: centerFontSize + 1 },
          ]}
          numberOfLines={1}
        >
          {centerText}
        </Text>
        {subLabel ? (
          <Text
            style={[
              s.pieSubText,
              { fontSize: subFontSize, color: resolvedSubTextColor },
            ]}
            numberOfLines={1}
          >
            {subLabel}
          </Text>
        ) : null}
      </View>
    </View>
  );
}

const s = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  abs: {
    position: 'absolute',
  },
  absTop: {
    position: 'absolute',
    top: 0,
  },
  absTopLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
  },
  absTopRight: {
    position: 'absolute',
    top: 0,
    right: 0,
  },
  clipRight: {
    position: 'absolute',
    top: 0,
    right: 0,
    overflow: 'hidden',
  },
  clipLeft: {
    position: 'absolute',
    top: 0,
    left: 0,
    overflow: 'hidden',
  },
  overflowHidden: {
    overflow: 'hidden',
  },
  arcWrap: {
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  ringCenterText: {
    ...fonts.medium,
    fontVariant: ['tabular-nums'],
  },
  ringSubText: {
    ...fonts.bold,
    marginTop: 2,
  },
  arcText: {
    ...fonts.semibold,
    fontVariant: ['tabular-nums'],
  },
  pieSubText: {
    ...fonts.regular,
    textTransform: 'uppercase',
    letterSpacing: 0.2,
    marginTop: 1,
  },
});
