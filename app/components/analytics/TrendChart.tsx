import { useId, useMemo } from "react";

import styles from "../../styles/app.analytics.next.module.css";

export interface TrendPoint {
  date: string;
  count: number;
}

/**
 * A day-bucketed line chart, drawn by the app rather than a charting library.
 *
 * Two things this deliberately does not do. It does not interpolate or smooth: every vertex is
 * a real day's count, because a smoothed curve invents values between the points it was given.
 * And it does not hide the numbers — the same series is rendered as a real table underneath,
 * visually hidden but present for screen readers and for anyone who needs the figures rather
 * than the shape. A chart that only exists as a picture is not reporting, it is decoration.
 */
export function TrendChart({
  points,
  label,
  emptyMessage,
}: {
  points: TrendPoint[];
  label: string;
  emptyMessage: string;
}) {
  const titleId = useId();
  const gradientId = useId();

  const geometry = useMemo(() => {
    if (points.length === 0) return null;

    const width = 640;
    const height = 180;
    const padding = { top: 12, right: 8, bottom: 22, left: 8 };
    const plotWidth = width - padding.left - padding.right;
    const plotHeight = height - padding.top - padding.bottom;

    const peak = Math.max(...points.map((point) => point.count), 1);
    // A single point has no span to divide by; it sits in the middle rather than at x=NaN.
    const step = points.length > 1 ? plotWidth / (points.length - 1) : 0;

    const coords = points.map((point, index) => ({
      x: padding.left + (points.length > 1 ? index * step : plotWidth / 2),
      y: padding.top + plotHeight - (point.count / peak) * plotHeight,
      point,
    }));

    const line = coords.map((coord, index) => `${index === 0 ? "M" : "L"}${coord.x.toFixed(1)},${coord.y.toFixed(1)}`).join(" ");
    const area = `${line} L${coords[coords.length - 1].x.toFixed(1)},${(padding.top + plotHeight).toFixed(1)} L${coords[0].x.toFixed(1)},${(padding.top + plotHeight).toFixed(1)} Z`;

    return { width, height, coords, line, area, peak, baseline: padding.top + plotHeight };
  }, [points]);

  const total = points.reduce((sum, point) => sum + point.count, 0);

  if (!geometry || total === 0) {
    return (
      <div className={styles.chartEmpty}>
        <p className={styles.chartEmptyText}>{emptyMessage}</p>
      </div>
    );
  }

  const first = points[0];
  const last = points[points.length - 1];

  return (
    <figure className={styles.chart}>
      <svg
        className={styles.chartSvg}
        viewBox={`0 0 ${geometry.width} ${geometry.height}`}
        preserveAspectRatio="none"
        role="img"
        aria-labelledby={titleId}
      >
        <title id={titleId}>
          {label}: {total} in total, peaking at {geometry.peak} on a single day.
        </title>
        <defs>
          <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="var(--color-brand)" stopOpacity="0.18" />
            <stop offset="100%" stopColor="var(--color-brand)" stopOpacity="0" />
          </linearGradient>
        </defs>

        <line
          x1="0"
          y1={geometry.baseline}
          x2={geometry.width}
          y2={geometry.baseline}
          className={styles.chartAxis}
        />
        <path d={geometry.area} fill={`url(#${gradientId})`} />
        <path d={geometry.line} className={styles.chartLine} />

        {/* Only the peak is marked. A dot on every day turns a 90-point series into noise. */}
        {geometry.coords
          .filter((coord) => coord.point.count === geometry.peak)
          .slice(0, 1)
          .map((coord) => (
            <circle key={coord.point.date} cx={coord.x} cy={coord.y} r="3.5" className={styles.chartPeak} />
          ))}
      </svg>

      <figcaption className={styles.chartCaption}>
        <span>{formatAxisDate(first.date)}</span>
        <span>{formatAxisDate(last.date)}</span>
      </figcaption>

      {/* The same series, as figures. Hidden visually, read by assistive technology. */}
      <table className={styles.visuallyHidden}>
        <caption>{label} by day</caption>
        <thead>
          <tr>
            <th scope="col">Date</th>
            <th scope="col">Count</th>
          </tr>
        </thead>
        <tbody>
          {points.map((point) => (
            <tr key={point.date}>
              <th scope="row">{point.date}</th>
              <td>{point.count}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </figure>
  );
}

function formatAxisDate(value: string) {
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return new Intl.DateTimeFormat("en", { month: "short", day: "numeric" }).format(parsed);
}
