import { Canvas, useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import { useMemo, useRef, useState } from "react";
import * as THREE from "three";

function Coin({ unlocked, glyph, color }: { unlocked: boolean; glyph: string; color: string }) {
  const g = useRef<THREE.Group>(null);
  const [hover, setHover] = useState(false);
  const [spin, setSpin] = useState(0);
  useFrame((_, dt) => {
    if (!g.current) return;
    const target = spin * Math.PI * 2 + (hover ? 0.5 : 0);
    g.current.rotation.y += (target - g.current.rotation.y) * Math.min(1, dt * 4) + (hover ? 0 : dt * 0.4);
  });
  const c = unlocked ? color : "#5b4a72";
  // Glyph drawn onto a canvas texture: no font download needed.
  const face = useMemo(() => {
    const cv = document.createElement("canvas"); cv.width = cv.height = 256;
    const x = cv.getContext("2d")!;
    x.font = "150px system-ui, 'Apple Color Emoji', 'Segoe UI Emoji', sans-serif"; x.textAlign = "center"; x.textBaseline = "middle";
    x.globalAlpha = unlocked ? 1 : 0.35; x.fillText(glyph, 128, 140);
    const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; return t;
  }, [glyph, unlocked]);
  return (
    <Float speed={2} floatIntensity={unlocked ? 0.8 : 0.2} rotationIntensity={0.2}>
      <group ref={g} onPointerOver={() => setHover(true)} onPointerOut={() => setHover(false)} onClick={() => setSpin((s) => s + 1)}>
        <mesh rotation={[Math.PI / 2, 0, 0]}>
          <cylinderGeometry args={[1, 1, 0.22, 64]} />
          <meshStandardMaterial color={c} metalness={0.85} roughness={0.22} emissive={c} emissiveIntensity={unlocked ? 0.25 : 0} />
        </mesh>
        <mesh position={[0, 0, 0.115]}><torusGeometry args={[0.86, 0.05, 16, 64]} /><meshStandardMaterial color="#fff" metalness={1} roughness={0.2} /></mesh>
        <mesh position={[0, 0, 0.116]}><circleGeometry args={[0.8, 64]} /><meshBasicMaterial map={face} transparent /></mesh>
      </group>
    </Float>
  );
}

export type Badge = { id: string; glyph: string; color: string; unlocked: boolean };

/** All achievement badges in ONE canvas (browsers cap WebGL contexts): hover to tilt, click to spin. */
export default function BadgeWall({ badges, cols = 4, onSelect }: { badges: Badge[]; cols?: number; onSelect?: (id: string) => void }) {
  const rows = Math.ceil(badges.length / cols);
  return (
    <div style={{ height: rows * 150 }}>
      <Canvas dpr={[1, 1.5]} orthographic camera={{ position: [0, 0, 10], zoom: 62 }} gl={{ alpha: true }} style={{ cursor: "pointer" }}>
        <ambientLight intensity={0.7} />
        <directionalLight position={[2, 3, 6]} intensity={2.5} />
        <pointLight position={[-4, -2, 4]} intensity={30} color="#ff6ad5" />
        {badges.map((b, i) => (
          <group key={b.id} position={[((i % cols) - (cols - 1) / 2) * 2.5, (-(Math.floor(i / cols)) + (rows - 1) / 2) * 2.4, 0]} onClick={() => onSelect?.(b.id)}>
            <Coin unlocked={b.unlocked} glyph={b.glyph} color={b.color} />
          </group>
        ))}
      </Canvas>
    </div>
  );
}
