import { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { makeFabric, makeGarment, yarnNames } from '../lib/fabric-preview';
import type { BodySize, YarnName } from '../lib/fabric-preview';
import type { ApparelDoc, ChartDoc } from '../lib/types';

function disposeScene(scene: THREE.Scene) {
  const resources = new Set<{ dispose(): void }>();
  scene.traverse(object => {
    const child = object as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
    if (child.geometry) resources.add(child.geometry);
    if (child.material) {
      if (child.material.map) resources.add(child.material.map);
      resources.add(child.material);
    }
  });
  for (const resource of resources) resource.dispose();
}

export default function ThreePreview({ doc }: { doc: ChartDoc | ApparelDoc }) {
  const apparel = doc.type === 'apparel';
  const measurements = doc.type === 'apparel' ? doc.apparel.measurements : undefined;
  const viewport = useRef<HTMLDivElement>(null);
  const cameraAction = useRef<((direction: string) => void) | null>(null);
  const [yarn, setYarn] = useState<YarnName>('wool');
  const [hex, setHex] = useState('#88aa92');
  const [round, setRound] = useState('knitReading' in doc && doc.knitReading === 'round');
  const [body, setBody] = useState<BodySize>({ height: 168, chest: measurements?.chest ?? 92, shoulder: measurements?.shoulder ?? 39 });
  const [error, setError] = useState('');

  useEffect(() => {
    const root = viewport.current!;
    let renderer: THREE.WebGLRenderer;
    try { renderer = new THREE.WebGLRenderer({ antialias: true }); }
    catch { setError('이 브라우저에서 3D를 열려면 WebGL 2가 필요합니다.'); return; }
    setError('');
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    renderer.domElement.setAttribute('aria-label', apparel ? '인체 모형 착용 3D' : '편물 3D');
    root.replaceChildren(renderer.domElement);
    const scene = new THREE.Scene();
    scene.background = new THREE.Color('#f4f5ee');
    scene.add(new THREE.HemisphereLight('#fffdf0', '#9aadb4', 2));
    const mainLight = new THREE.DirectionalLight('#fff9e8', 2.25);
    mainLight.position.set(3, 4, 4);
    scene.add(mainLight);
    const object = doc.type === 'apparel' ? makeGarment(doc, body, yarn) : makeFabric(doc, { hex, yarn, round });
    scene.add(object);
    const camera = new THREE.PerspectiveCamera(35, 1, 0.03, 35);
    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enablePan = false;
    const bounds = new THREE.Box3().setFromObject(object);
    bounds.getCenter(controls.target);
    const distance = Math.max(2.7, bounds.getSize(new THREE.Vector3()).length() * 1.6);
    const render = () => renderer.render(scene, camera);
    const angle = (direction: string) => {
      const theta = ({ front: 0, side: Math.PI / 2, back: Math.PI, initial: Math.PI / 8 } as Record<string, number>)[direction];
      camera.position.set(Math.sin(theta) * distance, controls.target.y + 0.1, Math.cos(theta) * distance);
      controls.update();
      render();
    };
    cameraAction.current = angle;
    controls.addEventListener('change', render);
    const resize = () => {
      const width = Math.max(1, root.clientWidth);
      const height = Math.max(1, root.clientHeight);
      camera.aspect = width / height;
      camera.updateProjectionMatrix();
      renderer.setSize(width, height);
      render();
    };
    const observer = new ResizeObserver(resize);
    observer.observe(root);
    angle('initial');
    resize();
    return () => {
      cameraAction.current = null;
      observer.disconnect();
      controls.dispose();
      disposeScene(scene);
      renderer.dispose();
      renderer.domElement.remove();
    };
  }, [apparel, body, doc, hex, round, yarn]);

  return <div className="fabric-preview">
    <div className="fabric-view" ref={viewport} />
    {error && <p role="alert">{error}</p>}
    <div className="fabric-controls">
      <label>실 종류<select value={yarn} onChange={e => setYarn(e.target.value as YarnName)}>
        {Object.entries(yarnNames).map(([key, name]) => <option key={key} value={key}>{name}</option>)}
      </select></label>
      {!apparel && <><label>기본 실 색상<input type="color" value={hex} onChange={e => setHex(e.target.value)} /></label>
        <label>편물 형태<select value={round ? 'round' : 'flat'} onChange={e => setRound(e.target.value === 'round')}>
          <option value="flat">평면</option><option value="round">원통</option>
        </select></label></>}
      {apparel && Object.entries({ height: ['키', 130, 195], chest: ['가슴 둘레', 55, 155], shoulder: ['어깨 너비', 25, 65] })
        .map(([key, [label, min, max]]) => <label key={key}>{label} {body[key as keyof BodySize]} cm
          <input type="range" min={min} max={max} value={body[key as keyof BodySize]} onChange={e => {
            const value = Number(e.target.value);
            setBody(previous => ({ ...previous, [key]: value }));
          }} /></label>)}
    </div>
    <div className="fabric-angles">
      {Object.entries({ front: '앞', side: '옆', back: '뒤' }).map(([key, label]) =>
        <button type="button" className="soft-button" key={key} disabled={Boolean(error)} onClick={() => cameraAction.current?.(key)}>{label}</button>)}
    </div>
    <p className="dialog-note">{apparel ? '입력한 치수를 반영한 착용 미리보기입니다. 실제 원단의 움직임은 포함하지 않습니다.' : '차트 기호와 실 색을 반영한 미리보기입니다. 드래그해 돌리고 스크롤해 확대하세요.'}</p>
  </div>;
}
