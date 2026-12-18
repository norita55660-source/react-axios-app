import { Canvas, useFrame } from "@react-three/fiber";
import { Float, OrbitControls, Html } from "@react-three/drei";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";

export type OrbRing = { label: string; value: number };

function ArcRing({ radius, value, color, tilt, i, label, onHover }: { radius: number; value: number; color: THREE.Color; tilt: number; i: number; label: string; onHover: (s: string | null) => void }) {
  const g = useRef<THREE.Group>(null);
  const [hover, setHover] = useState(false);
  const arc = Math.max(0.0001, (Math.min(100, value) / 100) * Math.PI * 2);
  useFrame((_, dt) => { if (g.current) g.current.rotation.z += dt * (0.25 + i * 0.12) * (i % 2 ? -1 : 1); });
  return (
    <group rotation={[tilt, i * 0.6, 0]}>
      <group ref={g}>
        <mesh>
          <torusGeometry args={[radius, 0.035, 16, 160]} />
          <meshBasicMaterial color="#ffffff" transparent opacity={0.1} />
        </mesh>
        <mesh scale={hover ? 1.04 : 1} onPointerOver={(e) => { e.stopPropagation(); setHover(true); onHover(`${label} · ${Math.round(value)}%`); }} onPointerOut={() => { setHover(false); onHover(null); }}>
          <torusGeometry args={[radius, hover ? 0.13 : 0.1, 24, 200, arc]} />
          <meshStandardMaterial color={color} emissive={color} emissiveIntensity={hover ? 1.6 : 0.9} roughness={0.3} metalness={0.4} />
        </mesh>
      </group>
    </group>
  );
}

function Core({ value, color }: { value: number; color: THREE.Color }) {
  const m = useRef<THREE.Mesh>(null);
  useFrame(({ clock }) => { if (m.current) m.current.scale.setScalar(1 + Math.sin(clock.elapsedTime * 1.6) * 0.03); });
  return (
    <Float speed={2} floatIntensity={0.4} rotationIntensity={0.4}>
      <mesh ref={m}>
        <sphereGeometry args={[0.9, 64, 64]} />
        <meshPhysicalMaterial color={color} transmission={0.85} thickness={1.2} roughness={0.08} clearcoat={1} iridescence={1} iridescenceIOR={1.4} emissive={color} emissiveIntensity={0.15 + (value / 100) * 0.5} />
      </mesh>
    </Float>
  );
}

/** Interactive 3D progress visualisation: glass core + one orbiting arc per metric (arc length = progress). */
export default function ProgressOrb({ rings, value }: { rings: OrbRing[]; value: number }) {
  const [tip, setTip] = useState<string | null>(null);
  const colors = useMemo(() => {
    const cs = getComputedStyle(document.documentElement);
    const rgb = (v: string) => new THREE.Color(...cs.getPropertyValue(v).trim().split(/\s+/).map((n) => Number(n) / 255) as [number, number, number]);
    return [rgb("--accent"), rgb("--accent-2"), rgb("--accent-soft"), new THREE.Color("#7dd3fc")];
  }, []);
  return (
    <Canvas dpr={[1, 1.75]} camera={{ position: [0, 0.6, 5.2], fov: 42 }} gl={{ alpha: true, antialias: true }}>
      <ambientLight intensity={0.7} />
      <pointLight position={[3, 3, 4]} intensity={40} color={colors[0]} />
      <pointLight position={[-3, -2, 2]} intensity={30} color={colors[1]} />
      <Core value={value} color={colors[1]} />
      {rings.map((r, i) => <ArcRing key={r.label} i={i} radius={1.35 + i * 0.32} value={r.value} label={r.label} color={colors[i % colors.length]} tilt={Math.PI / 2.4 + i * 0.18} onHover={setTip} />)}
      {tip && <Html center position={[0, -2.15, 0]}><div className="whitespace-nowrap rounded-full bg-black/60 px-3 py-1 text-xs font-semibold text-white backdrop-blur">{tip}</div></Html>}
      <OrbitControls enableZoom={false} enablePan={false} autoRotate autoRotateSpeed={0.6} minPolarAngle={Math.PI / 3} maxPolarAngle={(2 * Math.PI) / 3} />
    </Canvas>
  );
}
