import { Canvas, useFrame } from "@react-three/fiber";
import { Float } from "@react-three/drei";
import { useMemo, useRef } from "react";
import * as THREE from "three";

function accentColors() {
  const cs = getComputedStyle(document.documentElement);
  const rgb = (v: string) => new THREE.Color(...cs.getPropertyValue(v).trim().split(/\s+/).map((n) => Number(n) / 255) as [number, number, number]);
  return { a: rgb("--accent"), b: rgb("--accent-2"), soft: rgb("--accent-soft") };
}

function GlassBlob({ position, scale, color, speed = 1, kind = "sphere" }: { position: [number, number, number]; scale: number; color: THREE.Color; speed?: number; kind?: "sphere" | "torus" | "knot" | "ico" }) {
  const ref = useRef<THREE.Mesh>(null);
  useFrame((_, dt) => { if (ref.current) { ref.current.rotation.x += dt * 0.12 * speed; ref.current.rotation.y += dt * 0.18 * speed; } });
  return (
    <Float speed={1.2 * speed} rotationIntensity={0.6} floatIntensity={1.4}>
      <mesh ref={ref} position={position} scale={scale}>
        {kind === "sphere" && <sphereGeometry args={[1, 48, 48]} />}
        {kind === "torus" && <torusGeometry args={[1, 0.36, 32, 96]} />}
        {kind === "knot" && <torusKnotGeometry args={[0.8, 0.26, 160, 24]} />}
        {kind === "ico" && <icosahedronGeometry args={[1, 1]} />}
        <meshPhysicalMaterial color={color} roughness={0.12} metalness={0.05} transmission={0.92} thickness={1.4} ior={1.35} clearcoat={1} clearcoatRoughness={0.1} iridescence={0.8} iridescenceIOR={1.3} transparent opacity={0.9} attenuationColor={color} attenuationDistance={2} />
      </mesh>
    </Float>
  );
}

function Rig() {
  useFrame(({ camera, pointer }) => {
    camera.position.x += (pointer.x * 0.6 - camera.position.x) * 0.03;
    camera.position.y += (pointer.y * 0.4 - camera.position.y) * 0.03;
    camera.lookAt(0, 0, 0);
  });
  return null;
}

/** Decorative floating glass objects behind the UI. Pointer-parallax, low DPR, no external assets. */
export default function Scene() {
  const c = useMemo(accentColors, []);
  return (
    <Canvas dpr={[1, 1.5]} camera={{ position: [0, 0, 9], fov: 45 }} gl={{ antialias: true, alpha: true, powerPreference: "low-power" }} style={{ pointerEvents: "none" }}>
      <ambientLight intensity={0.6} />
      <directionalLight position={[4, 6, 5]} intensity={2.2} color={c.soft} />
      <pointLight position={[-6, -2, 3]} intensity={40} color={c.b} />
      <pointLight position={[6, 3, 2]} intensity={30} color={c.a} />
      <GlassBlob position={[6.6, 3.1, -4]} scale={1.1} color={c.a} kind="sphere" />
      <GlassBlob position={[-5, -2.2, -2]} scale={1.3} color={c.b} kind="torus" speed={0.7} />
      <GlassBlob position={[6.4, -3.2, -4]} scale={0.75} color={c.soft} kind="knot" speed={0.9} />
      <GlassBlob position={[-4.2, 2.8, -4]} scale={0.6} color={c.a} kind="ico" speed={1.3} />
      <GlassBlob position={[1.5, -4.6, -7]} scale={0.8} color={c.b} kind="sphere" speed={0.6} />
      <Rig />
    </Canvas>
  );
}
