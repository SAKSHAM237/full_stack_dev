import React, { useEffect, useImperativeHandle, useRef } from 'react';
import * as THREE from 'three';
import CONSTELLATIONS from '../data/constellations.json';
import { DSOS, DSO_TYPE_COLORS, STARS } from '../utils/catalogs.js';
import {
  CARDINALS,
  SKY_RADIUS,
  azAltToVector3,
  bvToRgb,
  computeConstellationHorizontal,
  computeDsoHorizontal,
  computeStarHorizontal,
  eqjToThreeQuaternion,
  eqjToUnitVector3,
  vector3ToAzAlt,
} from '../utils/astronomy.js';
import {
  applyYawOffset,
  computeAdaptiveSlerpAlpha,
  computeHorizonRoll,
  computeTargetGuidance,
  levelCameraHorizon,
  normalizeSigned180,
} from '../utils/gyroOrientation.js';
import {
  createAtmosphereMaterial,
  createDsoMaterial,
  createLunarSurfaceTexture,
  createMoonMaterial,
  createStarfieldMaterial,
} from '../three/skyShaders.js';

function createGlowTexture(innerColor, outerColor = 'rgba(0,0,0,0)') {
  const size = 128;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(size / 2, size / 2, 1, size / 2, size / 2, size / 2);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.28, innerColor);
  grad.addColorStop(1, outerColor);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildStarfieldGeometry() {
  const count = STARS.length;
  const positions = new Float32Array(count * 3);
  const mags = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const radius = SKY_RADIUS - 10;

  for (let i = 0; i < count; i += 1) {
    const s = STARS[i];
    const dir = eqjToUnitVector3(s.ra, s.dec);
    positions[i * 3] = dir.x * radius;
    positions[i * 3 + 1] = dir.y * radius;
    positions[i * 3 + 2] = dir.z * radius;
    mags[i] = s.mag;
    const [r, g, b] = bvToRgb(s.bv);
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aMag', new THREE.BufferAttribute(mags, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function buildDsoGeometry() {
  const count = DSOS.length;
  const positions = new Float32Array(count * 3);
  const mags = new Float32Array(count);
  const kinds = new Float32Array(count);
  const sizes = new Float32Array(count);
  const colors = new Float32Array(count * 3);
  const radius = SKY_RADIUS - 13;

  for (let i = 0; i < count; i += 1) {
    const d = DSOS[i];
    const dir = eqjToUnitVector3(d.ra, d.dec);
    positions[i * 3] = dir.x * radius;
    positions[i * 3 + 1] = dir.y * radius;
    positions[i * 3 + 2] = dir.z * radius;
    mags[i] = d.mag !== null ? d.mag : d.isMessier || d.isCaldwell ? 8.5 : 11.5;
    kinds[i] = d.typeIndex;
    sizes[i] = d.majAx || 4;
    const [r, g, b] = DSO_TYPE_COLORS[d.typeIndex] || DSO_TYPE_COLORS[10];
    colors[i * 3] = r;
    colors[i * 3 + 1] = g;
    colors[i * 3 + 2] = b;
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aMag', new THREE.BufferAttribute(mags, 1));
  geometry.setAttribute('aKind', new THREE.BufferAttribute(kinds, 1));
  geometry.setAttribute('aSize', new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aColor', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

function buildConstellationGeometry() {
  const vertices = [];
  const radius = SKY_RADIUS - 12;

  for (const con of CONSTELLATIONS) {
    for (const poly of con.segments) {
      for (let i = 0; i < poly.length - 1; i += 1) {
        const [ra1, dec1] = poly[i];
        const [ra2, dec2] = poly[i + 1];
        const p1 = eqjToUnitVector3(ra1, dec1).multiplyScalar(radius);
        const p2 = eqjToUnitVector3(ra2, dec2).multiplyScalar(radius);
        vertices.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geometry;
}

function buildEquatorialGridGeometry() {
  const vertices = [];
  const radius = SKY_RADIUS - 14;
  const stepDeg = 5;

  // RA meridians every 2 hours (12 lines)
  for (let h = 0; h < 24; h += 2) {
    for (let dec = -75; dec < 75; dec += stepDeg) {
      const p1 = eqjToUnitVector3(h, dec).multiplyScalar(radius);
      const p2 = eqjToUnitVector3(h, dec + stepDeg).multiplyScalar(radius);
      vertices.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  }

  // Dec parallels every 15 degrees
  for (let dec = -75; dec <= 75; dec += 15) {
    for (let h = 0; h < 24; h += 0.25) {
      const p1 = eqjToUnitVector3(h, dec).multiplyScalar(radius);
      const p2 = eqjToUnitVector3(h + 0.25, dec).multiplyScalar(radius);
      vertices.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geometry;
}

function buildAzimuthalGridGeometry() {
  const vertices = [];
  const radius = SKY_RADIUS - 16;

  // Azimuth lines every 30 deg
  for (let az = 0; az < 360; az += 30) {
    for (let alt = -60; alt < 85; alt += 5) {
      const p1 = azAltToVector3(az, alt, radius);
      const p2 = azAltToVector3(az, alt + 5, radius);
      vertices.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  }

  // Altitude circles every 15 deg
  for (let alt = -60; alt <= 75; alt += 15) {
    for (let az = 0; az < 360; az += 4) {
      const p1 = azAltToVector3(az, alt, radius);
      const p2 = azAltToVector3(az + 4, alt, radius);
      vertices.push(p1.x, p1.y, p1.z, p2.x, p2.y, p2.z);
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  return geometry;
}

function buildHorizonLandscape() {
  const group = new THREE.Group();
  const radius = SKY_RADIUS - 50;
  const segs = 256;

  // Subtle mountain ridge silhouette rising gently 0.3 to 1.6 deg along the horizon
  const ridgePositions = [];
  const ridgeIndices = [];

  for (let i = 0; i <= segs; i += 1) {
    const az = (i / segs) * 360;
    const rad = (az * Math.PI) / 180;
    const ridgeAlt =
      0.55 +
      0.45 * Math.sin(rad * 3.0 + 0.5) +
      0.32 * Math.sin(rad * 7.0 + 1.9) +
      0.20 * Math.cos(rad * 13.0 + 0.8);

    const topPt = azAltToVector3(az, Math.max(0.15, ridgeAlt), radius);
    const botPt = azAltToVector3(az, -89.5, radius);
    ridgePositions.push(topPt.x, topPt.y, topPt.z, botPt.x, botPt.y, botPt.z);

    if (i < segs) {
      const base = i * 2;
      ridgeIndices.push(base, base + 1, base + 2, base + 2, base + 1, base + 3);
    }
  }

  const groundGeom = new THREE.BufferGeometry();
  groundGeom.setAttribute('position', new THREE.Float32BufferAttribute(ridgePositions, 3));
  groundGeom.setIndex(ridgeIndices);
  const groundMat = new THREE.MeshBasicMaterial({
    color: 0x05080e,
    side: THREE.DoubleSide,
    transparent: false,
    depthWrite: true,
  });
  group.add(new THREE.Mesh(groundGeom, groundMat));

  // Crisp horizon reference ring at Alt = 0
  const ringPts = [];
  for (let az = 0; az <= 360; az += 2) {
    const p = azAltToVector3(az, 0, radius - 0.5);
    ringPts.push(p.x, p.y, p.z);
  }
  const ringGeom = new THREE.BufferGeometry();
  ringGeom.setAttribute('position', new THREE.Float32BufferAttribute(ringPts, 3));
  const ringMat = new THREE.LineBasicMaterial({
    color: 0x5c7596,
    transparent: true,
    opacity: 0.35,
  });
  group.add(new THREE.Line(ringGeom, ringMat));

  return group;
}

const SkyDomeCanvas = React.forwardRef(function SkyDomeCanvas(
  {
    simDate,
    observer,
    solarBodies,
    jupiterMoons,
    minorBodies,
    issObject,
    selectedObject,
    onSelectObject,
    toggles,
    sensorEnabled,
    sensorQuaternionRef,
    hasLiveSensorSampleRef,
    firstMeasureRef,
    yawOffsetRef,
    horizonLockedRef,
    onNudgeYawOffset,
    onTelemetryUpdate,
    onGuidanceUpdate,
  },
  ref
) {
  const containerRef = useRef(null);
  const labelsLayerRef = useRef(null);
  const stateRef = useRef({
    simDate,
    observer,
    solarBodies,
    jupiterMoons,
    minorBodies,
    issObject,
    selectedObject,
    toggles,
    sensorEnabled,
    onNudgeYawOffset,
  });

  stateRef.current = {
    simDate,
    observer,
    solarBodies,
    jupiterMoons,
    minorBodies,
    issObject,
    selectedObject,
    toggles,
    sensorEnabled,
    onNudgeYawOffset,
  };

  const viewRef = useRef({
    az: 180,
    alt: 25,
    fov: 68,
    slew: null, // { startAz, startAlt, targetAz, targetAlt, startTime, duration }
  });

  const sceneObjectsRef = useRef(null);
  const domPoolRef = useRef(null);

  useImperativeHandle(ref, () => ({
    slewTo(azDeg, altDeg) {
      const v = viewRef.current;
      v.slew = {
        startAz: v.az,
        startAlt: v.alt,
        targetAz: ((azDeg % 360) + 360) % 360,
        targetAlt: Math.max(-86, Math.min(86, altDeg)),
        startTime: performance.now(),
        duration: 680,
      };
    },
    getViewState() {
      return { ...viewRef.current };
    },
  }));

  useEffect(() => {
    const container = containerRef.current;
    const labelsLayer = labelsLayerRef.current;
    if (!container || !labelsLayer) return undefined;

    const renderer = new THREE.WebGLRenderer({
      antialias: true,
      powerPreference: 'high-performance',
    });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(container.clientWidth, container.clientHeight);
    renderer.domElement.className = 'sky-canvas';
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(
      viewRef.current.fov,
      container.clientWidth / container.clientHeight,
      0.1,
      2000
    );
    camera.position.set(0, 0, 0);

    // 1. Atmosphere sky dome
    const atmoMaterial = createAtmosphereMaterial();
    const atmoMesh = new THREE.Mesh(new THREE.SphereGeometry(950, 48, 32), atmoMaterial);
    scene.add(atmoMesh);

    // 2. Equatorial celestial group (stars, constellations, eq grid)
    const celestialGroup = new THREE.Group();
    scene.add(celestialGroup);

    const starMaterial = createStarfieldMaterial();
    const starPoints = new THREE.Points(buildStarfieldGeometry(), starMaterial);
    celestialGroup.add(starPoints);

    const constellationMat = new THREE.LineBasicMaterial({
      color: 0x5c84bc,
      transparent: true,
      opacity: 0.34,
    });
    const constellationLines = new THREE.LineSegments(buildConstellationGeometry(), constellationMat);
    celestialGroup.add(constellationLines);

    const eqGridMat = new THREE.LineBasicMaterial({
      color: 0x52468e,
      transparent: true,
      opacity: 0.28,
    });
    const eqGridLines = new THREE.LineSegments(buildEquatorialGridGeometry(), eqGridMat);
    celestialGroup.add(eqGridLines);

    // Deep Sky Objects (Messier, Caldwell, NGC/IC, nebulae, galaxies, clusters)
    const dsoMaterial = createDsoMaterial();
    const dsoPoints = new THREE.Points(buildDsoGeometry(), dsoMaterial);
    celestialGroup.add(dsoPoints);

    // 3. Horizontal Azimuthal Grid
    const azGridMat = new THREE.LineBasicMaterial({
      color: 0x2d6a7e,
      transparent: true,
      opacity: 0.3,
    });
    const azGridLines = new THREE.LineSegments(buildAzimuthalGridGeometry(), azGridMat);
    scene.add(azGridLines);

    // Minor bodies (dwarf planets, TNOs, asteroids, comets) in horizontal space
    const minorGeom = new THREE.BufferGeometry();
    const minorMat = new THREE.PointsMaterial({
      size: 4.5,
      sizeAttenuation: false,
      vertexColors: true,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    });
    const minorPoints = new THREE.Points(minorGeom, minorMat);
    scene.add(minorPoints);
    let lastMinorBodiesRef = null;

    // 4. Solar system meshes
    const solarGroup = new THREE.Group();
    scene.add(solarGroup);

    const lunarTex = createLunarSurfaceTexture();
    const moonMat = createMoonMaterial(lunarTex);
    const bodyNodes = {};

    const sunGlowTex = createGlowTexture('rgba(255, 244, 196, 0.95)', 'rgba(255, 190, 90, 0)');
    const planetGlowTex = createGlowTexture('rgba(255, 255, 255, 0.85)', 'rgba(255, 255, 255, 0)');

    for (const def of [
      { id: 'Sun', color: 0xfff5d6, r: 9.5, glow: 46 },
      { id: 'Moon', color: 0xffffff, r: 8.5, isMoon: true },
      { id: 'Mercury', color: 0xc8c3bc, r: 2.2, glow: 9 },
      { id: 'Venus', color: 0xfae8c8, r: 3.1, glow: 14 },
      { id: 'Mars', color: 0xe87b58, r: 2.7, glow: 12 },
      { id: 'Jupiter', color: 0xe5c79e, r: 3.6, glow: 15 },
      { id: 'Saturn', color: 0xe8d8ae, r: 3.2, glow: 14, hasRing: true },
      { id: 'Uranus', color: 0x9ce0eb, r: 2.3, glow: 9 },
      { id: 'Neptune', color: 0x6f9fff, r: 2.3, glow: 9 },
      { id: 'Pluto', color: 0xd7c5b2, r: 1.7, glow: 6.5 },
    ]) {
      const holder = new THREE.Group();
      const geom = new THREE.SphereGeometry(def.r, 24, 24);
      const mat = def.isMoon
        ? moonMat
        : new THREE.MeshBasicMaterial({ color: def.color });
      const mesh = new THREE.Mesh(geom, mat);
      holder.add(mesh);

      if (def.glow) {
        const spriteMat = new THREE.SpriteMaterial({
          map: def.id === 'Sun' ? sunGlowTex : planetGlowTex,
          color: def.color,
          transparent: true,
          opacity: def.id === 'Sun' ? 0.9 : 0.65,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        const sprite = new THREE.Sprite(spriteMat);
        sprite.scale.set(def.glow, def.glow, 1);
        holder.add(sprite);
      }

      if (def.hasRing) {
        const ringGeom = new THREE.RingGeometry(def.r * 1.45, def.r * 2.35, 36);
        const ringMat = new THREE.MeshBasicMaterial({
          color: 0xd9c79b,
          side: THREE.DoubleSide,
          transparent: true,
          opacity: 0.72,
        });
        const ring = new THREE.Mesh(ringGeom, ringMat);
        ring.rotation.x = Math.PI * 0.38;
        ring.rotation.y = 0.25;
        holder.add(ring);
      }

      solarGroup.add(holder);
      bodyNodes[def.id] = holder;
    }

    const moonNodes = {};
    for (const def of [
      { key: 'io', color: 0xf4d36e },
      { key: 'europa', color: 0xdce4ef },
      { key: 'ganymede', color: 0xc9c2b2 },
      { key: 'callisto', color: 0x9b968d },
    ]) {
      const mMesh = new THREE.Mesh(
        new THREE.SphereGeometry(0.55, 10, 10),
        new THREE.MeshBasicMaterial({ color: def.color })
      );
      mMesh.visible = false;
      solarGroup.add(mMesh);
      moonNodes[def.key] = mMesh;
    }

    // 5. Horizon & Ground Landscape (added AFTER stars/planets or rendered with depthTest so horizon occludes below-horizon sky when enabled)
    const groundGroup = buildHorizonLandscape();
    scene.add(groundGroup);

    sceneObjectsRef.current = {
      renderer,
      scene,
      camera,
      atmoMaterial,
      starMaterial,
      dsoMaterial,
      dsoPoints,
      minorPoints,
      minorGeom,
      minorMat,
      celestialGroup,
      constellationLines,
      eqGridLines,
      azGridLines,
      groundGroup,
      moonMat,
      bodyNodes,
      moonNodes,
    };

    // Build imperative 2D overlay DOM nodes for zero-lag 60fps label projection
    const createPool = () => {
      labelsLayer.innerHTML = '';

      const cardinalEls = CARDINALS.map((c) => {
        const el = document.createElement('div');
        el.className = `sky-cardinal-label${c.major ? ' major' : ''}`;
        el.textContent = c.label;
        labelsLayer.appendChild(el);
        return { ...c, el };
      });

      const constellationEls = CONSTELLATIONS.map((c) => {
        const el = document.createElement('div');
        el.className = 'sky-constellation-label';
        el.textContent = c.name;
        labelsLayer.appendChild(el);
        return {
          ...c,
          eqjVec: eqjToUnitVector3(c.ra, c.dec).multiplyScalar(SKY_RADIUS - 12),
          el,
        };
      });

      const brightNamedStars = STARS.filter((s) => s.name && s.mag <= 3.6).map((s) => {
        const el = document.createElement('div');
        el.className = 'sky-object-label';
        el.textContent = s.name;
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const { simDate: d, observer: obs } = stateRef.current;
          onSelectObject(computeStarHorizontal(s, d, obs));
        });
        labelsLayer.appendChild(el);
        return {
          ...s,
          eqjVec: eqjToUnitVector3(s.ra, s.dec).multiplyScalar(SKY_RADIUS - 10),
          el,
        };
      });

      const dsoLabelItems = DSOS.filter(
        (d) => d.isMessier || (d.isCaldwell && d.mag !== null && d.mag <= 8.5)
      ).map((d) => {
        const el = document.createElement('div');
        el.className = 'sky-object-label dso';
        el.textContent = d.name ? `${d.desig} ${d.name}` : d.desig;
        el.style.display = 'none';
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const { simDate: dt, observer: obs } = stateRef.current;
          onSelectObject(computeDsoHorizontal(d, dt, obs));
        });
        labelsLayer.appendChild(el);
        return {
          ...d,
          eqjVec: eqjToUnitVector3(d.ra, d.dec).multiplyScalar(SKY_RADIUS - 13),
          el,
        };
      });

      const solarEls = {};
      for (const id of ['Sun', 'Moon', 'Mercury', 'Venus', 'Mars', 'Jupiter', 'Saturn', 'Uranus', 'Neptune', 'Pluto']) {
        const el = document.createElement('div');
        el.className = 'sky-object-label planet';
        el.textContent = id;
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const body = stateRef.current.solarBodies.find((b) => b.key === id);
          if (body) onSelectObject(body);
        });
        labelsLayer.appendChild(el);
        solarEls[id] = el;
      }

      const moonEls = {};
      for (const key of ['io', 'europa', 'ganymede', 'callisto']) {
        const el = document.createElement('div');
        el.className = 'sky-object-label moon';
        el.textContent = key.charAt(0).toUpperCase() + key.slice(1);
        el.style.display = 'none';
        el.addEventListener('click', (e) => {
          e.stopPropagation();
          const m = (stateRef.current.jupiterMoons || []).find((x) => x.key === key);
          if (m) onSelectObject(m);
        });
        labelsLayer.appendChild(el);
        moonEls[key] = el;
      }

      const selectedMinorLabelEl = document.createElement('div');
      selectedMinorLabelEl.className = 'sky-object-label minor';
      selectedMinorLabelEl.style.display = 'none';
      labelsLayer.appendChild(selectedMinorLabelEl);

      const issMarkerEl = document.createElement('div');
      issMarkerEl.className = 'sky-iss-marker';
      issMarkerEl.style.display = 'none';
      issMarkerEl.addEventListener('click', (e) => {
        e.stopPropagation();
        if (stateRef.current.issObject) {
          onSelectObject(stateRef.current.issObject);
        }
      });
      labelsLayer.appendChild(issMarkerEl);

      const issLabelEl = document.createElement('div');
      issLabelEl.className = 'sky-object-label iss';
      issLabelEl.textContent = 'ISS';
      issLabelEl.style.display = 'none';
      issLabelEl.addEventListener('click', (e) => {
        e.stopPropagation();
        if (stateRef.current.issObject) {
          onSelectObject(stateRef.current.issObject);
        }
      });
      labelsLayer.appendChild(issLabelEl);

      const reticleEl = document.createElement('div');
      reticleEl.className = 'sky-selection-reticle';
      reticleEl.style.display = 'none';
      labelsLayer.appendChild(reticleEl);

      return {
        cardinalEls,
        constellationEls,
        brightNamedStars,
        dsoLabelItems,
        solarEls,
        moonEls,
        selectedMinorLabelEl,
        issMarkerEl,
        issLabelEl,
        reticleEl,
      };
    };

    domPoolRef.current = createPool();

    // Pointer / Drag / Pinch controls
    const activePointers = new Map();
    let dragStart = null;
    let totalDragDist = 0;
    let prevPinchDist = null;

    const canvas = renderer.domElement;

    const onPointerDown = (e) => {
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      canvas.setPointerCapture?.(e.pointerId);

      if (activePointers.size === 1) {
        dragStart = { x: e.clientX, y: e.clientY };
        totalDragDist = 0;
        viewRef.current.slew = null;
      } else if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        prevPinchDist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
      }
    };

    const onPointerMove = (e) => {
      if (!activePointers.has(e.pointerId)) return;
      activePointers.set(e.pointerId, { x: e.clientX, y: e.clientY });

      if (activePointers.size === 2) {
        const pts = Array.from(activePointers.values());
        const dist = Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
        if (prevPinchDist !== null && dist > 0) {
          const delta = prevPinchDist - dist;
          viewRef.current.fov = Math.max(15, Math.min(110, viewRef.current.fov + delta * 0.14));
        }
        prevPinchDist = dist;
        return;
      }

      if (activePointers.size === 1 && dragStart) {
        const dx = e.clientX - dragStart.x;
        const dy = e.clientY - dragStart.y;
        totalDragDist += Math.hypot(dx, dy);
        dragStart = { x: e.clientX, y: e.clientY };

        const scale = viewRef.current.fov / Math.max(container.clientHeight, 500);
        if (stateRef.current.sensorEnabled) {
          // Stellarium-style live horizontal compass fine-tune offset while gyro remains active
          stateRef.current.onNudgeYawOffset?.(-dx * scale);
        } else {
          viewRef.current.az = (((viewRef.current.az - dx * scale) % 360) + 360) % 360;
          viewRef.current.alt = Math.max(-88, Math.min(88, viewRef.current.alt + dy * scale));
        }
      }
    };

    // Pre-allocated scratch vectors for zero-GC mobile tap picking
    const pickProj = new THREE.Vector3();
    const pickWorldVec = new THREE.Vector3();
    const pickTempVec = new THREE.Vector3();

    const pickNearestObject = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      const width = rect.width;
      const height = rect.height;
      const px = clientX - rect.left;
      const py = clientY - rect.top;

      const {
        solarBodies: bodies,
        jupiterMoons: jMoons,
        minorBodies: minors,
        issObject: iss,
        simDate: d,
        observer: obs,
        toggles: tg,
      } = stateRef.current;
      const candidates = [];

      const projectPoint = (worldVec) => {
        pickProj.copy(worldVec).project(camera);
        if (pickProj.z >= 1) return null;
        return {
          sx: (pickProj.x * 0.5 + 0.5) * width,
          sy: (-pickProj.y * 0.5 + 0.5) * height,
        };
      };

      if (iss && (!tg.landscape || iss.altitude >= -1)) {
        const p = projectPoint(azAltToVector3(iss.azimuth, iss.altitude, 476, pickTempVec));
        if (p) {
          const dist = Math.hypot(p.sx - px, p.sy - py);
          if (dist < 26) candidates.push({ dist, priority: 0, obj: iss });
        }
      }

      for (const body of bodies) {
        if (tg.landscape && body.altitude < -2) continue;
        const p = projectPoint(azAltToVector3(body.azimuth, body.altitude, 480, pickTempVec));
        if (p) {
          const dist = Math.hypot(p.sx - px, p.sy - py);
          if (dist < 28) candidates.push({ dist, priority: 1, obj: body });
        }
      }

      if (Array.isArray(jMoons) && viewRef.current.fov < 25) {
        for (const m of jMoons) {
          if (tg.landscape && m.altitude < -2) continue;
          const p = projectPoint(azAltToVector3(m.azimuth, m.altitude, 479, pickTempVec));
          if (p) {
            const dist = Math.hypot(p.sx - px, p.sy - py);
            if (dist < 18) candidates.push({ dist, priority: 1, obj: m });
          }
        }
      }

      // Check Deep Sky Objects (Messier, Caldwell, NGC/IC, nebulae, galaxies)
      if (tg.dsos) {
        const dsoLimitMag = viewRef.current.fov < 25 ? 13 : viewRef.current.fov < 50 ? 10.5 : 8.5;
        for (const dso of DSOS) {
          if (!dso.isMessier && !dso.isCaldwell && dso.mag !== null && dso.mag > dsoLimitMag) continue;
          eqjToUnitVector3(dso.ra, dso.dec, pickWorldVec)
            .multiplyScalar(SKY_RADIUS - 13)
            .applyQuaternion(celestialGroup.quaternion);
          if (tg.landscape && pickWorldVec.y < -6) continue;
          const p = projectPoint(pickWorldVec);
          if (p) {
            const dist = Math.hypot(p.sx - px, p.sy - py);
            if (dist < 22) {
              candidates.push({ dist: dist + (dso.isMessier ? 0 : 4), priority: 2, dso });
            }
          }
        }
      }

      // Check minor bodies (dwarf planets, TNOs, asteroids, comets)
      if (tg.minorBodies && Array.isArray(minors)) {
        for (const mb of minors) {
          if (tg.landscape && mb.altitude < -2) continue;
          if (mb.typeCode !== 'DP' && viewRef.current.fov > 55 && mb.magnitude !== null && mb.magnitude > 9.5) continue;
          const p = projectPoint(azAltToVector3(mb.azimuth, mb.altitude, 478, pickTempVec));
          if (p) {
            const dist = Math.hypot(p.sx - px, p.sy - py);
            if (dist < 18) {
              candidates.push({ dist: dist + (mb.typeCode === 'DP' ? 2 : 8), priority: 2, obj: mb });
            }
          }
        }
      }

      // Check stars in EQJ transformed to world space (sorted brightest-first)
      const starLimitMag = viewRef.current.fov < 25 ? 7.5 : viewRef.current.fov < 45 ? 6.4 : 5.2;
      for (const s of STARS) {
        if (s.mag > starLimitMag) break;
        eqjToUnitVector3(s.ra, s.dec, pickWorldVec)
          .multiplyScalar(SKY_RADIUS - 10)
          .applyQuaternion(celestialGroup.quaternion);
        if (tg.landscape && pickWorldVec.y < -8) continue;
        const p = projectPoint(pickWorldVec);
        if (p) {
          const dist = Math.hypot(p.sx - px, p.sy - py);
          if (dist < 20) {
            candidates.push({
              dist: dist + Math.max(0, s.mag) * 1.4,
              priority: 2,
              star: s,
            });
          }
        }
      }

      // Check constellation centers when constellations are visible
      if (tg.constellations || tg.constellationLabels) {
        for (const c of CONSTELLATIONS) {
          eqjToUnitVector3(c.ra, c.dec, pickWorldVec)
            .multiplyScalar(SKY_RADIUS - 12)
            .applyQuaternion(celestialGroup.quaternion);
          if (tg.landscape && pickWorldVec.y < 0) continue;
          const p = projectPoint(pickWorldVec);
          if (p) {
            const dist = Math.hypot(p.sx - px, p.sy - py);
            if (dist < 22) {
              candidates.push({ dist: dist + 14, priority: 3, constellation: c });
            }
          }
        }
      }

      candidates.sort((a, b) => a.priority - b.priority || a.dist - b.dist);
      const best = candidates[0];
      if (!best) {
        onSelectObject(null);
        return;
      }
      if (best.obj) onSelectObject(best.obj);
      else if (best.dso) onSelectObject(computeDsoHorizontal(best.dso, d, obs));
      else if (best.star) onSelectObject(computeStarHorizontal(best.star, d, obs));
      else if (best.constellation) onSelectObject(computeConstellationHorizontal(best.constellation, d, obs));
    };

    const onPointerUp = (e) => {
      const wasSingleClick = activePointers.size === 1 && totalDragDist < 8;
      activePointers.delete(e.pointerId);
      if (activePointers.size < 2) prevPinchDist = null;
      if (activePointers.size === 0) dragStart = null;

      if (wasSingleClick) {
        pickNearestObject(e.clientX, e.clientY);
      }
    };

    const onWheel = (e) => {
      e.preventDefault();
      viewRef.current.fov = Math.max(15, Math.min(110, viewRef.current.fov + e.deltaY * 0.045));
    };

    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerup', onPointerUp);
    canvas.addEventListener('pointercancel', onPointerUp);
    canvas.addEventListener('wheel', onWheel, { passive: false });

    const onResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      renderer.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', onResize);

    // Animation loop
    let animId = 0;
    let lastUiSync = 0;
    let lastFrameTime = performance.now();
    let smoothedLabelRollDeg = 0;
    const lookDir = new THREE.Vector3();
    const tmpVec = new THREE.Vector3();
    const desiredSensorQuat = new THREE.Quaternion();
    const manualEuler = new THREE.Euler(0, 0, 0, 'YXZ');
    let prevSensorMode = stateRef.current.sensorEnabled;

    const applyLabelRoll = (el, baseTransform, rollDeg) => {
      if (Math.abs(rollDeg) < 0.4) {
        el.style.transform = baseTransform;
      } else {
        el.style.transform = `${baseTransform} rotate(${rollDeg.toFixed(1)}deg)`;
      }
    };

    const projectToScreen = (worldVec, width, height) => {
      tmpVec.copy(worldVec).project(camera);
      if (tmpVec.z >= 1 || tmpVec.x < -1.15 || tmpVec.x > 1.15 || tmpVec.y < -1.15 || tmpVec.y > 1.15) {
        return null;
      }
      return {
        x: (tmpVec.x * 0.5 + 0.5) * width,
        y: (-tmpVec.y * 0.5 + 0.5) * height,
      };
    };

    const renderFrame = (now) => {
      animId = requestAnimationFrame(renderFrame);
      const dtSec = Math.max(0.001, Math.min(0.1, (now - lastFrameTime) / 1000));
      lastFrameTime = now;

      const {
        simDate: curDate,
        observer: curObs,
        solarBodies: curBodies,
        jupiterMoons: curMoons,
        minorBodies: curMinors,
        issObject: curIss,
        selectedObject: curSelected,
        toggles: curToggles,
        sensorEnabled: isSensor,
      } = stateRef.current;

      // Sync manual angles when leaving sensor mode so view stays put and horizon levels cleanly
      if (prevSensorMode && !isSensor) {
        camera.getWorldDirection(lookDir);
        const { azimuth, altitude } = vector3ToAzAlt(lookDir);
        viewRef.current.az = azimuth;
        viewRef.current.alt = Math.max(-88, Math.min(88, altitude));
        smoothedLabelRollDeg = 0;
      }
      prevSensorMode = isSensor;

      // Camera orientation (FOV-scaled frame-rate-independent Sensor SLERP vs Manual Drag/Slew)
      if (isSensor && hasLiveSensorSampleRef?.current && sensorQuaternionRef?.current) {
        applyYawOffset(sensorQuaternionRef.current, yawOffsetRef?.current || 0, desiredSensorQuat);
        if (horizonLockedRef?.current) {
          levelCameraHorizon(desiredSensorQuat, desiredSensorQuat);
        }
        const isFirst = Boolean(firstMeasureRef?.current);
        const deltaRad = camera.quaternion.angleTo(desiredSensorQuat);
        const alpha = computeAdaptiveSlerpAlpha(camera.fov, deltaRad, dtSec, isFirst);
        if (isFirst) {
          camera.quaternion.copy(desiredSensorQuat);
          if (firstMeasureRef) firstMeasureRef.current = false;
        } else {
          camera.quaternion.slerp(desiredSensorQuat, alpha);
        }
      } else {
        const slew = viewRef.current.slew;
        if (slew) {
          const t = Math.min(1, (now - slew.startTime) / slew.duration);
          const ease = 1 - Math.pow(1 - t, 3);
          let deltaAz = slew.targetAz - slew.startAz;
          if (deltaAz > 180) deltaAz -= 360;
          if (deltaAz < -180) deltaAz += 360;
          viewRef.current.az = (((slew.startAz + deltaAz * ease) % 360) + 360) % 360;
          viewRef.current.alt = slew.startAlt + (slew.targetAlt - slew.startAlt) * ease;
          if (t >= 1) viewRef.current.slew = null;
        }

        manualEuler.set(
          THREE.MathUtils.degToRad(viewRef.current.alt),
          THREE.MathUtils.degToRad(-viewRef.current.az),
          0,
          'YXZ'
        );
        camera.quaternion.setFromEuler(manualEuler);
      }

      if (Math.abs(camera.fov - viewRef.current.fov) > 0.01) {
        camera.fov = viewRef.current.fov;
        camera.updateProjectionMatrix();
      }

      // Update celestial sphere rotation for current simDate & observer
      eqjToThreeQuaternion(curDate, curObs, celestialGroup.quaternion);

      // Atmosphere & daytime star fade
      const sunBody = curBodies.find((b) => b.key === 'Sun');
      const sunAltDeg = sunBody ? sunBody.altitude : -30;
      const sunDir = sunBody
        ? azAltToVector3(sunBody.azimuth, sunBody.altitude, 1)
        : new THREE.Vector3(0, -1, 0);

      atmoMaterial.uniforms.uSunDir.value.copy(sunDir);
      atmoMaterial.uniforms.uSunAltDeg.value = sunAltDeg;
      atmoMaterial.uniforms.uAtmoEnabled.value = curToggles.atmosphere ? 1.0 : 0.0;

      const daylightDim = curToggles.atmosphere
        ? Math.max(0.08, Math.min(1.0, 1.0 - (sunAltDeg + 12) / 18))
        : 1.0;

      const fovScale = Math.min(1.85, Math.max(0.75, 70 / camera.fov));
      starMaterial.uniforms.uFovScale.value = fovScale;
      starMaterial.uniforms.uSkyDim.value = daylightDim;
      // Dynamically reveal faint Hipparcos/Gaia DR3 stars (up to mag 7.6) when zooming in
      starMaterial.uniforms.uLimitMag.value = Math.max(5.5, Math.min(7.8, 7.9 - camera.fov * 0.03));

      dsoMaterial.uniforms.uFovScale.value = fovScale;
      dsoMaterial.uniforms.uSkyDim.value = daylightDim;
      dsoMaterial.uniforms.uLimitMag.value = Math.max(7.2, Math.min(12.2, 13.0 - camera.fov * 0.075));

      moonMat.uniforms.uSunDir.value.copy(sunDir);
      moonMat.uniforms.uSkyDim.value = daylightDim;

      // Toggle layers
      constellationLines.visible = curToggles.constellations;
      eqGridLines.visible = curToggles.eqGrid;
      azGridLines.visible = curToggles.azGrid;
      dsoPoints.visible = curToggles.dsos !== false;
      minorPoints.visible = curToggles.minorBodies !== false;
      groundGroup.visible = curToggles.landscape;

      // Rebuild minor-body GPU buffers only when the propagated batch reference updates
      if (Array.isArray(curMinors) && curMinors !== lastMinorBodiesRef) {
        lastMinorBodiesRef = curMinors;
        const n = curMinors.length;
        const pos = new Float32Array(n * 3);
        const col = new Float32Array(n * 3);
        for (let i = 0; i < n; i += 1) {
          const mb = curMinors[i];
          azAltToVector3(mb.azimuth, mb.altitude, 478, tmpVec);
          pos[i * 3] = tmpVec.x;
          pos[i * 3 + 1] = tmpVec.y;
          pos[i * 3 + 2] = tmpVec.z;
          if (mb.typeCode === 'DP') {
            col[i * 3] = 0.96; col[i * 3 + 1] = 0.78; col[i * 3 + 2] = 0.52;
          } else if (mb.typeCode === 'COM') {
            col[i * 3] = 0.52; col[i * 3 + 1] = 0.9; col[i * 3 + 2] = 1.0;
          } else if (mb.typeCode === 'TNO') {
            col[i * 3] = 0.74; col[i * 3 + 1] = 0.68; col[i * 3 + 2] = 0.98;
          } else {
            col[i * 3] = 0.58; col[i * 3 + 1] = 0.72; col[i * 3 + 2] = 0.85;
          }
        }
        minorGeom.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        minorGeom.setAttribute('color', new THREE.BufferAttribute(col, 3));
        minorGeom.computeBoundingSphere();
      }
      minorMat.opacity = daylightDim * (camera.fov < 35 ? 0.88 : 0.42);

      // Position solar system bodies
      const planetScale = Math.max(0.55, Math.min(1.25, camera.fov / 68));
      for (const body of curBodies) {
        const node = bodyNodes[body.key];
        if (!node) continue;
        azAltToVector3(body.azimuth, body.altitude, 480, node.position);
        node.scale.setScalar(planetScale);
        if (body.key === 'Moon' || body.key === 'Saturn') {
          node.lookAt(0, 0, 0);
        }
      }

      if (Array.isArray(curMoons)) {
        for (const m of curMoons) {
          const mNode = moonNodes[m.key];
          if (!mNode) continue;
          mNode.visible = camera.fov < 25 || curSelected?.id === m.id;
          if (mNode.visible) {
            azAltToVector3(m.azimuth, m.altitude, 479, mNode.position);
            mNode.scale.setScalar(Math.max(0.4, Math.min(1.0, camera.fov / 32)));
          }
        }
      }

      renderer.render(scene, camera);

      // Project crisp 2D labels (with Stellarium-style gravity-aligned counter-rotation in free-roll mode)
      let targetLabelRollDeg = 0;
      if (isSensor && hasLiveSensorSampleRef?.current && !horizonLockedRef?.current) {
        const { rollDeg, stability } = computeHorizonRoll(camera.quaternion);
        targetLabelRollDeg = rollDeg * stability;
        const rollDelta = normalizeSigned180(targetLabelRollDeg - smoothedLabelRollDeg);
        const rollLerp = 1 - Math.exp(-14 * dtSec);
        smoothedLabelRollDeg = normalizeSigned180(smoothedLabelRollDeg + rollDelta * rollLerp);
      } else {
        smoothedLabelRollDeg = 0;
      }

      const pool = domPoolRef.current;
      const width = container.clientWidth;
      const height = container.clientHeight;

      if (pool) {
        for (const c of pool.cardinalEls) {
          const p = projectToScreen(azAltToVector3(c.az, 0.2, SKY_RADIUS - 52, tmpVec), width, height);
          if (p) {
            c.el.style.display = 'block';
            c.el.style.left = `${p.x}px`;
            c.el.style.top = `${p.y}px`;
            applyLabelRoll(c.el, 'translate(-50%, -100%)', smoothedLabelRollDeg);
          } else {
            c.el.style.display = 'none';
          }
        }

        const showConLabels = curToggles.constellationLabels;
        for (const c of pool.constellationEls) {
          if (!showConLabels || (c.rank > 2 && camera.fov > 55)) {
            c.el.style.display = 'none';
            continue;
          }
          tmpVec.copy(c.eqjVec).applyQuaternion(celestialGroup.quaternion);
          if (curToggles.landscape && tmpVec.y < 0) {
            c.el.style.display = 'none';
            continue;
          }
          const p = projectToScreen(tmpVec, width, height);
          if (p) {
            c.el.style.display = 'block';
            c.el.style.left = `${p.x}px`;
            c.el.style.top = `${p.y}px`;
            applyLabelRoll(c.el, 'translate(-50%, -50%)', smoothedLabelRollDeg);
          } else {
            c.el.style.display = 'none';
          }
        }

        const starMagLabelCutoff = camera.fov < 25 ? 3.6 : camera.fov < 45 ? 2.8 : camera.fov < 65 ? 2.1 : 1.35;
        for (const s of pool.brightNamedStars) {
          if (s.mag > starMagLabelCutoff || daylightDim < 0.25) {
            s.el.style.display = 'none';
            continue;
          }
          tmpVec.copy(s.eqjVec).applyQuaternion(celestialGroup.quaternion);
          if (curToggles.landscape && tmpVec.y < 2) {
            s.el.style.display = 'none';
            continue;
          }
          const p = projectToScreen(tmpVec, width, height);
          if (p) {
            s.el.style.display = 'block';
            s.el.style.left = `${p.x}px`;
            s.el.style.top = `${p.y}px`;
            applyLabelRoll(s.el, 'translate(10px, -50%)', smoothedLabelRollDeg);
          } else {
            s.el.style.display = 'none';
          }
        }

        // Deep Sky Object labels (Messier / bright Caldwell, capped cleanly so mobile stays readable)
        const showDsos = curToggles.dsos !== false && daylightDim >= 0.35;
        const dsoLabelMagCutoff = camera.fov < 25 ? 10.5 : camera.fov < 48 ? 7.8 : 5.4;
        let visibleDsoLabels = 0;
        for (const d of pool.dsoLabelItems) {
          const dMag = d.mag !== null ? d.mag : 9.0;
          if (!showDsos || dMag > dsoLabelMagCutoff || visibleDsoLabels >= 36) {
            d.el.style.display = 'none';
            continue;
          }
          tmpVec.copy(d.eqjVec).applyQuaternion(celestialGroup.quaternion);
          if (curToggles.landscape && tmpVec.y < 2) {
            d.el.style.display = 'none';
            continue;
          }
          const p = projectToScreen(tmpVec, width, height);
          if (p) {
            visibleDsoLabels += 1;
            d.el.style.display = 'block';
            d.el.style.left = `${p.x}px`;
            d.el.style.top = `${p.y}px`;
            applyLabelRoll(d.el, 'translate(10px, -50%)', smoothedLabelRollDeg);
          } else {
            d.el.style.display = 'none';
          }
        }

        for (const body of curBodies) {
          const el = pool.solarEls[body.key];
          if (!el) continue;
          if (curToggles.landscape && body.altitude < -1.5) {
            el.style.display = 'none';
            continue;
          }
          if (body.key === 'Pluto' && camera.fov > 55 && curSelected?.id !== body.id) {
            el.style.display = 'none';
            continue;
          }
          const p = projectToScreen(azAltToVector3(body.azimuth, body.altitude, 480, tmpVec), width, height);
          if (p) {
            el.style.display = 'block';
            el.style.left = `${p.x}px`;
            el.style.top = `${p.y}px`;
            applyLabelRoll(el, 'translate(10px, -50%)', smoothedLabelRollDeg);
          } else {
            el.style.display = 'none';
          }
        }

        // Galilean moon labels when zoomed in close around Jupiter (or selected)
        if (Array.isArray(curMoons)) {
          for (const m of curMoons) {
            const el = pool.moonEls[m.key];
            if (!el) continue;
            const showMoon = (camera.fov < 22 || curSelected?.id === m.id) && (!curToggles.landscape || m.altitude >= -1);
            if (!showMoon) {
              el.style.display = 'none';
              continue;
            }
            const p = projectToScreen(azAltToVector3(m.azimuth, m.altitude, 479, tmpVec), width, height);
            if (p) {
              el.style.display = 'block';
              el.style.left = `${p.x}px`;
              el.style.top = `${p.y}px`;
              applyLabelRoll(el, 'translate(10px, -50%)', smoothedLabelRollDeg);
            } else {
              el.style.display = 'none';
            }
          }
        }

        // Show label for currently selected minor body or DSO outside default label set
        if (curSelected && curSelected.category === 'minor' && (!curToggles.landscape || curSelected.altitude >= -2)) {
          const p = projectToScreen(azAltToVector3(curSelected.azimuth, curSelected.altitude, 478, tmpVec), width, height);
          if (p) {
            pool.selectedMinorLabelEl.textContent = curSelected.name;
            pool.selectedMinorLabelEl.style.display = 'block';
            pool.selectedMinorLabelEl.style.left = `${p.x}px`;
            pool.selectedMinorLabelEl.style.top = `${p.y}px`;
            applyLabelRoll(pool.selectedMinorLabelEl, 'translate(10px, -50%)', smoothedLabelRollDeg);
          } else {
            pool.selectedMinorLabelEl.style.display = 'none';
          }
        } else {
          pool.selectedMinorLabelEl.style.display = 'none';
        }

        if (curIss && (!curToggles.landscape || curIss.altitude >= -2)) {
          const p = projectToScreen(azAltToVector3(curIss.azimuth, curIss.altitude, 476, tmpVec), width, height);
          if (p) {
            pool.issMarkerEl.style.display = 'block';
            pool.issMarkerEl.style.left = `${p.x}px`;
            pool.issMarkerEl.style.top = `${p.y}px`;
            pool.issLabelEl.style.display = 'block';
            pool.issLabelEl.style.left = `${p.x}px`;
            pool.issLabelEl.style.top = `${p.y}px`;
            applyLabelRoll(pool.issLabelEl, 'translate(10px, -50%)', smoothedLabelRollDeg);
          } else {
            pool.issMarkerEl.style.display = 'none';
            pool.issLabelEl.style.display = 'none';
          }
        } else {
          pool.issMarkerEl.style.display = 'none';
          pool.issLabelEl.style.display = 'none';
        }

        if (curSelected) {
          const selPos = azAltToVector3(curSelected.azimuth, curSelected.altitude, 480, tmpVec);
          const p = projectToScreen(selPos, width, height);
          if (p) {
            pool.reticleEl.style.display = 'block';
            pool.reticleEl.style.left = `${p.x}px`;
            pool.reticleEl.style.top = `${p.y}px`;
          } else {
            pool.reticleEl.style.display = 'none';
          }
        } else {
          pool.reticleEl.style.display = 'none';
        }
      }

      // Throttled telemetry + target guidance updates (~12 Hz)
      if (now - lastUiSync > 85) {
        lastUiSync = now;
        camera.getWorldDirection(lookDir);
        const dirAltAz = vector3ToAzAlt(lookDir);
        onTelemetryUpdate?.({
          azimuth: dirAltAz.azimuth,
          altitude: dirAltAz.altitude,
          fov: camera.fov,
        });

        if (isSensor && curSelected) {
          onGuidanceUpdate?.(
            computeTargetGuidance(camera.quaternion, curSelected.azimuth, curSelected.altitude, camera.fov)
          );
        } else {
          onGuidanceUpdate?.(null);
        }
      }
    };

    animId = requestAnimationFrame(renderFrame);

    return () => {
      cancelAnimationFrame(animId);
      window.removeEventListener('resize', onResize);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerup', onPointerUp);
      canvas.removeEventListener('pointercancel', onPointerUp);
      canvas.removeEventListener('wheel', onWheel);
      renderer.dispose();
      dsoPoints.geometry.dispose();
      dsoMaterial.dispose();
      minorGeom.dispose();
      minorMat.dispose();
      lunarTex.dispose();
      sunGlowTex.dispose();
      planetGlowTex.dispose();
      if (canvas.parentNode === container) {
        container.removeChild(canvas);
      }
    };
  }, [onSelectObject, onTelemetryUpdate, onGuidanceUpdate, sensorQuaternionRef, hasLiveSensorSampleRef, firstMeasureRef, yawOffsetRef, horizonLockedRef]);

  return (
    <div className="sky-viewport">
      <div ref={containerRef} style={{ width: '100%', height: '100%' }} />
      <div ref={labelsLayerRef} className="sky-labels-layer" />
    </div>
  );
});

export default SkyDomeCanvas;
