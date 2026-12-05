import { ROTOR_H, ROTOR_W, rotorShapes, type RotorDims } from '../lib/rotor';

export function RotorSvg(d: RotorDims & { className?: string }) {
  const shapes = rotorShapes(d);
  return (
    <svg viewBox={`0 0 ${ROTOR_W} ${ROTOR_H}`} className={d.className ?? 'w-full h-auto'} role="img" aria-label="Geometria do rotor"
      style={{ fontFamily: 'Inter, sans-serif' }}>
      <rect x="0" y="0" width={ROTOR_W} height={ROTOR_H} fill="#fff" />
      {shapes.map((s, i) => {
        switch (s.t) {
          case 'line':
            return <line key={i} x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} stroke={s.stroke} strokeWidth={s.w} strokeDasharray={s.dash} />;
          case 'rect':
            return <rect key={i} x={s.x} y={s.y} width={s.w} height={s.h} rx={s.rx} fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} />;
          case 'poly':
            return <polygon key={i} points={s.points.map((p) => p.join(',')).join(' ')} fill={s.fill} stroke={s.stroke} strokeWidth={s.sw} />;
          case 'text':
            return <text key={i} x={s.x} y={s.y} fontSize={s.size} fill={s.fill} textAnchor={s.anchor} fontWeight={s.bold ? 600 : 400}>{s.text}</text>;
        }
      })}
    </svg>
  );
}
