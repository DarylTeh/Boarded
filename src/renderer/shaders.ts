export const vertexShader = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vUv = uv;
    vec4 view = modelViewMatrix * vec4(position, 1.0);
    vNormal = normalize(normalMatrix * normal);
    vView = -view.xyz;
    gl_Position = projectionMatrix * view;
  }
`;

/**
 * The surface texture is a mask (red: land, green: coastlines and grid); the theme supplies the
 * colours. Gentle shading, cities as small specks in the coast colour, a soft limb in the halo.
 */
export const globeShader = /* glsl */ `
  uniform sampler2D surface;
  uniform sampler2D lights;
  uniform vec3 ocean;
  uniform vec3 land;
  uniform vec3 coast;
  uniform vec3 halo;
  varying vec2 vUv;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    vec3 n = normalize(vNormal);
    float facing = clamp(dot(n, normalize(vView)), 0.0, 1.0);
    float sun = smoothstep(-0.25, 0.95, dot(n, normalize(vec3(-0.55, 0.5, 0.67))));
    vec4 mask = texture2D(surface, vUv);
    vec3 color = mix(ocean, land, mask.r);
    color = mix(color, coast, mask.g);
    color *= 0.9 + 0.1 * sun;
    color = mix(color, coast, texture2D(lights, vUv).r * 0.45);
    float rim = pow(1.0 - facing, 3.0);
    color = mix(color, halo, rim * 0.6);
    gl_FragColor = vec4(color, 1.0);
  }
`;

export const atmosphereShader = /* glsl */ `
  uniform vec3 tint;
  varying vec3 vNormal;
  varying vec3 vView;
  void main() {
    float depth = clamp(-dot(normalize(vNormal), normalize(vView)) / 0.48, 0.0, 1.0);
    float glow = pow(depth, 2.6) * 0.45;
    gl_FragColor = vec4(tint, glow);
  }
`;
