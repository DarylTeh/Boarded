import { useThree } from '@react-three/fiber';
import { useEffect, useMemo } from 'react';
import { BackSide, CanvasTexture, Color } from 'three';
import { atmosphereShader, globeShader, vertexShader } from './shaders';
import { globeCanvases, type GlobeData } from './textures';

export function Globe({ data }: { data: GlobeData }) {
  const gl = useThree((state) => state.gl);
  const uniforms = useMemo(() => {
    const canvases = globeCanvases(data);
    const texture = (canvas: HTMLCanvasElement) => {
      const map = new CanvasTexture(canvas);
      map.anisotropy = gl.capabilities.getMaxAnisotropy();
      return { value: map };
    };
    return { surface: texture(canvases.surface), lights: texture(canvases.lights) };
  }, [data, gl]);
  useEffect(
    () => () => {
      uniforms.surface.value.dispose();
      uniforms.lights.value.dispose();
    },
    [uniforms],
  );
  const tint = useMemo(() => ({ tint: { value: new Color('#9DB7D8') } }), []);
  return (
    <>
      {/* Sphere UVs put longitude 0 on +X; turn it to +Z to match latLonToVector. */}
      <mesh rotation-y={-Math.PI / 2}>
        <sphereGeometry args={[1, 128, 96]} />
        <shaderMaterial
          uniforms={uniforms}
          vertexShader={vertexShader}
          fragmentShader={globeShader}
        />
      </mesh>
      {/* Before the routes: they share a centre, so draw order would otherwise be arbitrary. */}
      <mesh renderOrder={-1}>
        <sphereGeometry args={[1.14, 96, 64]} />
        <shaderMaterial
          uniforms={tint}
          vertexShader={vertexShader}
          fragmentShader={atmosphereShader}
          side={BackSide}
          transparent
          depthWrite={false}
        />
      </mesh>
    </>
  );
}
