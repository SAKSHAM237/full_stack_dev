import * as THREE from 'three';

export function createAtmosphereMaterial() {
  return new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0, -1, 0) },
      uSunAltDeg: { value: -30.0 },
      uAtmoEnabled: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorldDir;
      void main() {
        vec4 worldPos = modelMatrix * vec4(position, 1.0);
        vWorldDir = normalize(worldPos.xyz);
        gl_Position = projectionMatrix * viewMatrix * worldPos;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uSunDir;
      uniform float uSunAltDeg;
      uniform float uAtmoEnabled;
      varying vec3 vWorldDir;

      void main() {
        vec3 dir = normalize(vWorldDir);
        float elev = clamp(dir.y, -0.35, 1.0);
        float horizonFactor = pow(1.0 - clamp(abs(dir.y), 0.0, 1.0), 3.0);

        // Deep night baseline
        vec3 nightZenith = vec3(0.010, 0.016, 0.036);
        vec3 nightHorizon = vec3(0.025, 0.045, 0.088);
        vec3 nightCol = mix(nightZenith, nightHorizon, horizonFactor * 0.72);

        if (uAtmoEnabled < 0.5) {
          gl_FragColor = vec4(vec3(0.008, 0.012, 0.024), 1.0);
          return;
        }

        // Twilight blend (-18 deg to +6 deg sun altitude)
        float twilightWeight = smoothstep(-18.0, 0.0, uSunAltDeg) * (1.0 - smoothstep(0.0, 10.0, uSunAltDeg));
        float dayWeight = smoothstep(-2.0, 14.0, uSunAltDeg);

        float sunCos = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunGlow = pow(sunCos, 6.0);
        float sunCoreGlow = pow(sunCos, 42.0);

        vec3 twZenith = vec3(0.022, 0.046, 0.125);
        vec3 twHorizon = mix(vec3(0.08, 0.12, 0.24), vec3(0.55, 0.26, 0.14), pow(sunCos, 2.2));
        vec3 twilightCol = mix(twZenith, twHorizon, horizonFactor);

        vec3 dayZenith = vec3(0.055, 0.18, 0.42);
        vec3 dayHorizon = vec3(0.32, 0.52, 0.76);
        vec3 dayCol = mix(dayZenith, dayHorizon, horizonFactor);
        dayCol += vec3(0.35, 0.30, 0.18) * sunCoreGlow;
        dayCol += vec3(0.14, 0.16, 0.20) * sunGlow;

        vec3 color = nightCol;
        color = mix(color, twilightCol, twilightWeight);
        color = mix(color, dayCol, dayWeight);

        // Darken cleanly below horizon
        if (dir.y < 0.0) {
          float below = smoothstep(0.0, -0.25, dir.y);
          color = mix(color, vec3(0.007, 0.010, 0.020), below * 0.85);
        }

        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}

export function createStarfieldMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uFovScale: { value: 1.0 },
      uSkyDim: { value: 1.0 },
      uLimitMag: { value: 6.2 },
    },
    vertexShader: /* glsl */ `
      attribute float aMag;
      attribute vec3 aColor;
      uniform float uPixelRatio;
      uniform float uFovScale;
      uniform float uLimitMag;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vColor = aColor;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        // Smoothly reveal fainter Hipparcos/Gaia stars (mag 6..7.5) as user zooms in
        float magFade = 1.0 - smoothstep(uLimitMag - 1.1, uLimitMag + 0.35, aMag);
        float brightness = clamp(1.38 - aMag * 0.185, 0.14, 1.9);
        gl_PointSize = clamp((brightness * 6.4 * uFovScale) * uPixelRatio, 1.35, 22.0);
        vAlpha = clamp(1.06 - aMag * 0.115, 0.18, 1.0) * magFade;
        if (vAlpha < 0.02) {
          gl_PointSize = 0.0;
        }
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSkyDim;
      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        if (vAlpha < 0.02) discard;
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv) * 2.0;
        if (d > 1.0) discard;

        // Sharp Airy-like stellar core + soft outer halo
        float core = exp(-d * d * 7.8);
        float halo = exp(-d * d * 2.2) * 0.32;
        float intensity = clamp(core + halo, 0.0, 1.0);

        gl_FragColor = vec4(vColor * (1.08 + core * 0.5), intensity * vAlpha * uSkyDim);
      }
    `,
  });
}

export function createDsoMaterial() {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uFovScale: { value: 1.0 },
      uSkyDim: { value: 1.0 },
      uLimitMag: { value: 9.8 },
    },
    vertexShader: /* glsl */ `
      attribute float aMag;
      attribute float aKind;
      attribute float aSize;
      attribute vec3 aColor;
      uniform float uPixelRatio;
      uniform float uFovScale;
      uniform float uLimitMag;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;

      void main() {
        vColor = aColor;
        vKind = aKind;
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mvPosition;

        float fade = 1.0 - smoothstep(uLimitMag - 1.5, uLimitMag + 0.8, aMag);
        float sizeBoost = clamp(aSize * 0.14, 1.0, 3.0);
        gl_PointSize = clamp((7.2 + sizeBoost * 2.6) * uFovScale * uPixelRatio, 4.0, 26.0);
        vAlpha = clamp(0.68 - max(0.0, aMag - 4.0) * 0.045, 0.22, 0.72) * fade;
        if (vAlpha < 0.03) {
          gl_PointSize = 0.0;
        }
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uSkyDim;
      varying vec3 vColor;
      varying float vAlpha;
      varying float vKind;

      void main() {
        if (vAlpha < 0.03) discard;
        vec2 uv = gl_PointCoord - vec2(0.5);
        float d = length(uv) * 2.0;
        if (d > 1.0) discard;

        float shape = 0.0;
        if (vKind < 0.5) {
          // Galaxy: tilted elliptical marker
          vec2 p = vec2(uv.x * 0.78 + uv.y * 0.45, -uv.x * 0.45 + uv.y * 0.78) * 2.4;
          float ed = length(vec2(p.x * 0.85, p.y * 1.55));
          float ring = exp(-pow((ed - 0.72) * 5.2, 2.0)) * 0.75;
          float core = exp(-ed * ed * 4.5) * 0.55;
          shape = ring + core;
        } else if (vKind < 2.5) {
          // Globular / Open cluster: crisp ring + soft core
          float ring = exp(-pow((d - 0.68) * 6.0, 2.0)) * 0.85;
          float core = vKind < 1.5 ? exp(-d * d * 8.0) * 0.65 : 0.0;
          shape = ring + core;
        } else if (vKind > 3.5 && vKind < 4.5) {
          // Planetary nebula: tight bright ring + central star
          float ring = exp(-pow((d - 0.56) * 7.5, 2.0)) * 0.9;
          float core = exp(-d * d * 18.0) * 0.7;
          shape = ring + core;
        } else {
          // Emission / Reflection / Dark nebula / SNR: soft diffuse diamond-glow
          float diamond = max(abs(uv.x), abs(uv.y)) * 2.0;
          float outline = exp(-pow((diamond - 0.68) * 6.2, 2.0)) * 0.62;
          float glow = exp(-d * d * 3.0) * 0.4;
          shape = outline + glow;
        }

        float alpha = clamp(shape, 0.0, 1.0) * vAlpha * uSkyDim;
        if (alpha < 0.02) discard;
        gl_FragColor = vec4(vColor, alpha);
      }
    `,
  });
}

export function createLunarSurfaceTexture() {
  const size = 256;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = '#c8ccd4';
  ctx.fillRect(0, 0, size, size);

  // Subtle deterministic mare patches + craters
  let seed = 4219;
  const rand = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };

  for (let i = 0; i < 28; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 16 + rand() * 44;
    const grad = ctx.createRadialGradient(x, y, 2, x, y, r);
    const shade = Math.floor(110 + rand() * 45);
    grad.addColorStop(0, `rgba(${shade}, ${shade + 2}, ${shade + 6}, 0.38)`);
    grad.addColorStop(1, 'rgba(160, 164, 172, 0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  for (let i = 0; i < 90; i += 1) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1.5 + rand() * 6.5;
    ctx.fillStyle = `rgba(90, 94, 102, ${0.12 + rand() * 0.18})`;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = `rgba(225, 228, 234, ${0.15 + rand() * 0.16})`;
    ctx.lineWidth = 0.8;
    ctx.stroke();
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createMoonMaterial(lunarTexture) {
  return new THREE.ShaderMaterial({
    transparent: true,
    uniforms: {
      uMap: { value: lunarTexture },
      uSunDir: { value: new THREE.Vector3(1, 0, 0) },
      uSkyDim: { value: 1.0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      varying vec3 vWorldNormal;
      void main() {
        vUv = uv;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap;
      uniform vec3 uSunDir;
      uniform float uSkyDim;
      varying vec2 vUv;
      varying vec3 vWorldNormal;

      void main() {
        vec3 albedo = texture2D(uMap, vUv).rgb;
        float ndotl = dot(normalize(vWorldNormal), normalize(uSunDir));
        float lit = smoothstep(-0.06, 0.08, ndotl);
        float lambert = max(ndotl, 0.0);
        // Subtle earthshine on dark hemisphere
        float earthshine = 0.08 * (0.4 + 0.6 * uSkyDim);
        vec3 color = albedo * (earthshine + lit * (0.55 + 0.55 * lambert));
        gl_FragColor = vec4(color, 1.0);
      }
    `,
  });
}
