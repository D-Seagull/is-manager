import type { ReactNode } from 'react';
import Svg, { Circle, Path, Rect } from 'react-native-svg';

import type { FlowStep } from '@/lib/planner';

/*
 * Step icons of the status rail, the web's drawings: a truck with its trailer
 * in `color`, arrows / ticks cut out in the circle's colour (`cut`).
 */
export function FlowIcon({ step, color, cut, size = 21 }: { step: FlowStep; color: string; cut: string; size?: number }) {
  const round = { fill: 'none', strokeLinecap: 'round', strokeLinejoin: 'round' } as const;
  const semi = (
    <>
      <Rect x={3.5} y={5.5} width={12.5} height={9} rx={0.8} fill={color} />
      <Path fill={color} fillRule="evenodd" d="M16.8 8.3h3.1l2.6 3.4v3.6h-5.7zM17.7 9.3h1.8l1.7 2.3h-3.5z" />
      <Rect x={3.5} y={14.9} width={19} height={1.2} rx={0.4} fill={color} />
      {[6.3, 10, 19.6].map((cx) => (
        <Circle key={cx} cx={cx} cy={17.6} r={1.55} fill="none" stroke={color} strokeWidth={1.5} />
      ))}
    </>
  );
  const tick = <Path {...round} d="M7 10.2l2 2 3.6-3.8" stroke={cut} strokeWidth={1.8} />;
  /** On the road (both ways): wind waves behind the truck. */
  const road = (
    <>
      {semi}
      <Path {...round} d="M0.4 8.2q0.8-1.2 1.6 0t1.6 0M0.4 11.6q0.8-1.2 1.6 0t1.6 0" stroke={color} strokeWidth={1.3} />
    </>
  );
  const parts: Record<FlowStep, ReactNode> = {
    ASSIGNED: (
      <Path
        fill={color}
        fillRule="evenodd"
        d="M8 3.5h8v2h2.5A1.5 1.5 0 0120 7v13a1.5 1.5 0 01-1.5 1.5h-13A1.5 1.5 0 014 20V7a1.5 1.5 0 011.5-1.5H8zM7.5 10h9v1.6h-9zM7.5 13.6h9v1.6h-9zM7.5 17.2h6v1.6h-6z"
      />
    ),
    ACCEPTED: (
      <>
        <Circle cx={12} cy={12} r={9.5} fill={color} />
        <Path {...round} d="M7.5 12.3l3 3 6-6.3" stroke={cut} strokeWidth={2.2} />
      </>
    ),
    TO_LOADING: road,
    AT_LOADING: (
      <>
        {semi}
        <Path {...round} d="M9.75 7v5.6M7.6 10.4l2.15 2.2 2.15-2.2" stroke={cut} strokeWidth={1.7} />
      </>
    ),
    LOADED: (
      <>
        {semi}
        <Path {...round} d="M9.75 0.6v3.4M8.2 2.6l1.55 1.6 1.55-1.6" stroke={color} strokeWidth={1.4} />
        {tick}
      </>
    ),
    TO_UNLOADING: road,
    AT_UNLOADING: (
      <>
        {semi}
        <Path {...round} d="M9.75 12.8V7.2M7.6 9.4l2.15-2.2 2.15 2.2" stroke={cut} strokeWidth={1.7} />
      </>
    ),
    DELIVERED: (
      <>
        {semi}
        <Path {...round} d="M9.75 4.2V0.8M8.2 2.4l1.55-1.6 1.55 1.6" stroke={color} strokeWidth={1.4} />
        {tick}
      </>
    ),
  };
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24">
      {parts[step]}
    </Svg>
  );
}
