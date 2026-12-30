import { useState, useRef, useEffect, useLayoutEffect, useMemo, useCallback } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import * as THREE from 'three';
import './App.css';

const GAP = 1.02;
const FACES = ['R', 'L', 'U', 'D', 'F', 'B'];

// Which axis each face turns around, and which layer it moves
const MOVES = {
  R: { axis: 'x', layer: 1 },
  L: { axis: 'x', layer: -1 },
  U: { axis: 'y', layer: 1 },
  D: { axis: 'y', layer: -1 },
  F: { axis: 'z', layer: 1 },
  B: { axis: 'z', layer: -1 },
};

const NAMES = { R: 'Right', L: 'Left', U: 'Top', D: 'Bottom', F: 'Front', B: 'Back' };

function describe(move) {
  const face = NAMES[move[0]];
  if (move.endsWith('2')) return `Turn the ${face} face two times`;
  if (move.endsWith("'")) return `Turn the ${face} face anticlockwise`;
  return `Turn the ${face} face clockwise`;
}

const HIGHLIGHT_TIME = 0.5; // seconds the face is shown before it turns
const TURN_TIME = 0.8;      // seconds for the turn itself

// Keeps the chosen pieces bright and dims the rest. Pass null to light everything.
function highlight(meshes, chosen) {
  meshes.forEach((mesh) => {
    const bright = !chosen || chosen.includes(mesh);
    mesh.material.forEach((m) => {
      if (!m.userData.base) m.userData.base = m.color.clone();
      m.color.copy(m.userData.base).multiplyScalar(bright ? 1 : 0.2);
    });
  });
}

function Cubie({ x, y, z }) {
  // Kept the same on every render, so turned pieces do not jump back
  const position = useMemo(() => [x * GAP, y * GAP, z * GAP], [x, y, z]);

  const colors = [
    x === 1 ? '#ff0000' : '#222222',  // Right
    x === -1 ? '#ff8800' : '#222222', // Left
    y === 1 ? '#ffffff' : '#222222',  // Top
    y === -1 ? '#ffff00' : '#222222', // Bottom
    z === 1 ? '#00cc44' : '#222222',  // Front
    z === -1 ? '#0066ff' : '#222222', // Back
  ];

  return (
    <mesh position={position}>
      <boxGeometry args={[0.98, 0.98, 0.98]} />
      {colors.map((color, i) => (
        <meshStandardMaterial key={i} attach={`material-${i}`} color={color} />
      ))}
    </mesh>
  );
}

// Picks the 9 pieces of a face and works out how far they turn
function getTurn(group, move) {
  const { axis, layer } = MOVES[move[0]];
  let angle = (-layer * Math.PI) / 2;
  if (move.endsWith("'")) angle = -angle;
  const meshes = group.children.filter((m) => Math.round(m.position[axis] / GAP) === layer);
  const axisVector = new THREE.Vector3();
  axisVector[axis] = 1;
  return { meshes, axisVector, angle };
}

function turnPiece(mesh, position, rotation, turn) {
  mesh.position.copy(position).applyQuaternion(turn);
  mesh.quaternion.copy(turn).multiply(rotation);
}

// start = moves already made. current = the move to animate now.
function RubiksCube({ start, current, watching, onMoveComplete }) {
  const group = useRef();
  const animation = useRef(null);
  const lastDone = useRef(null);

  useLayoutEffect(() => {
    start.forEach((move) => {
      const { meshes, axisVector, angle } = getTurn(group.current, move);
      const turn = new THREE.Quaternion().setFromAxisAngle(axisVector, angle);
      meshes.forEach((m) => turnPiece(m, m.position.clone(), m.quaternion.clone(), turn));
    });
  }, [start]);

  useFrame((_, delta) => {
    if (!current || current.id === lastDone.current) return;

    if (!animation.current) {
      const t = getTurn(group.current, current.name);
      if (watching) highlight(group.current.children, t.meshes);
      animation.current = {
        ...t,
        pieces: t.meshes.map((m) => [m, m.position.clone(), m.quaternion.clone()]),
        progress: 0,
        wait: watching ? 0.5 : 0,
      };
    }

    const a = animation.current;
    if (a.wait > 0) {
      a.wait -= delta;
      return;
    }
    a.progress = Math.min(a.progress + delta / (watching ? 0.7 : 0.3), 1);
    const turn = new THREE.Quaternion().setFromAxisAngle(a.axisVector, a.angle * a.progress);
    a.pieces.forEach(([mesh, position, rotation]) => turnPiece(mesh, position, rotation, turn));

    if (a.progress === 1) {
      highlight(group.current.children, null);
      animation.current = null;
      lastDone.current = current.id;
      onMoveComplete();
    }
  });

  const cubies = [];
  for (let x = -1; x <= 1; x++) {
    for (let y = -1; y <= 1; y++) {
      for (let z = -1; z <= 1; z++) {
        cubies.push(<Cubie key={`${x}${y}${z}`} x={x} y={y} z={z} />);
      }
    }
  }

  return <group ref={group}>{cubies}</group>;
}

// Each step: what to do, then [situation, moves to press]
const STEPS = [
  { title: 'Make the yellow cross', text: 'Bring the 4 yellow edge pieces to the bottom face, one at a time, to make a yellow plus around the yellow centre. The side colours do not need to match yet.', options: [
    ['Yellow is on top: turn the top (U) until it is above an empty bottom place, then turn that side. Front', 'F F'],
    ['Right', 'R R'], ['Back', 'B B'], ['Left', 'L L'],
    ['Yellow faces outwards on a top edge, and its top colour matches that side. Front', "U' R' F R"],
    ['Right', "U' B' R B"], ['Back', "U' L' B L"], ['Left', "U' F' L F"],
    ['Edge stuck in the middle: lift it out. Front-right', "R U R'"],
    ['Front-left', "L' U' L"], ['Back-right', "R' U R"], ['Back-left', "L U' L'"],
    ['Edge wrong at the bottom: turn that side twice to bring it up. Front', 'F F'],
  ] },
  { title: 'Set the edge pieces', text: 'Turn the bottom face until at least two edges match the centres on their sides. Then swap the two wrong edges, keeping the yellow plus at the bottom.', options: [
    ['Swap front and right', "F F U' R R U F F"], ['Swap right and back', "R R U' B B U R R"],
    ['Swap back and left', "B B U' L L U B B"], ['Swap left and front', "L L U' F F U L L"],
    ['Swap front and back', 'F F U U B B U U F F'], ['Swap right and left', 'R R U U L L U U R R'],
  ] },
  { title: 'Set the corner pieces', text: 'Find a corner with yellow in the top layer. Turn the top until it is above its correct place, between its matching colours. Move it down with yellow facing the bottom. Do this for all 4 corners.', options: [
    ['Front-right', "R U R' U'"], ['Front-left', "L' U' L U"], ['Back-right', "R' U' R U"], ['Back-left', "L U L' U'"],
  ] },
  { title: 'Solve the middle layer', text: 'Pick a top edge that has no white and no yellow. Turn the top until its front colour matches the centre. Then move it down to the left or right, towards the centre that matches its other colour.', options: [
    ['Front side, goes right', "U R U' R' U' F' U F"], ['Front side, goes left', "U' L' U L U F U' F'"],
    ['Right side, goes right', "U B U' B' U' R' U R"], ['Right side, goes left', "U' F' U F U R U' R'"],
    ['Back side, goes right', "U L U' L' U' B' U B"], ['Back side, goes left', "U' R' U R U B U' B'"],
    ['Left side, goes right', "U F U' F' U' L' U L"], ['Left side, goes left', "U' B' U B U L U' L'"],
  ] },
  { title: 'Solve the top face', text: 'First make a white plus on the top. Then turn each top corner until its white sticker faces up. The top face should be completely white.', options: [
    ['White plus', "F R U R' U' F'"],
    ['Turn a corner white side up', "R' D' R D"],
  ] },
  { title: 'Solve the top layer', text: 'Move the top corners to their correct places, then the top edges. Keep white on top. When every side matches its centre, the cube is solved.', options: [
    ["Corners: keep front-left", "R' F R' B B R F' R' B B R R"],
    ["Corners: keep back-left", "F' L F' R R F L' F' R R F F"],
    ["Corners: keep back-right", "L' B L' F F L B' L' F F L L"],
    ["Corners: keep front-right", "B' R B' L L B R' B' L L B B"],
    ['Edges: back matches', "R U' R U R U R U' R' U' R R"], ['Edges: front matches', "L U' L U L U L U' L' U' L L"],
    ['Edges: right matches', "F U' F U F U F U' F' U' F F"], ['Edges: left matches', "B U' B U B U B U' B' U' B B"],
  ] },
];

const NO_MOVES = [];
// Writes a repeated move as a double move: F F becomes F2
const formula = (moves) => moves.replace(/(\w) \1(?= |$)/g, '$12');

function App() {
  const [step, setStep] = useState(0);
  const [queue, setQueue] = useState([]);
  const [cubeKey, setCubeKey] = useState(0);
  const nextId = useRef(0);
  const info = STEPS[step];

  const addMoves = useCallback((names) => {
    const items = names.map((name) => ({ name, id: nextId.current++ }));
    setQueue((q) => [...q, ...items]);
  }, []);

  const press = useCallback(
    (move) => addMoves(move.endsWith('2') ? [move[0], move[0]] : [move]),
    [addMoves]
  );

  useEffect(() => {
    function onKeyDown(e) {
      if (e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
      const face = e.key.toUpperCase();
      if (FACES.includes(face)) press(e.shiftKey ? `${face}'` : face);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [press]);

  function scramble() {
    addMoves(Array.from({ length: 20 }, () =>
      FACES[Math.floor(Math.random() * 6)] + (Math.random() < 0.5 ? "'" : '')));
  }

  function reset() {
    setQueue([]);
    setCubeKey((k) => k + 1);
  }

  const moveRow = (suffix) => (
    <div className="rotation-buttons">
      {FACES.map((face) => (
        <button key={face + suffix} onClick={() => press(face + suffix)}>{face + suffix}</button>
      ))}
    </div>
  );

  return (
    <div className="app">
      <h1>Rubik's Cube Solver</h1>

      <div className="cube-layout">
        <div className="cube-column">
          <div className="cube-container">
            <Canvas camera={{ position: [5, 5, 7], fov: 45 }}>
              <ambientLight intensity={1.5} />
              <directionalLight position={[5, 5, 5]} intensity={2} />
              <RubiksCube
                key={cubeKey}
                start={NO_MOVES}
                current={queue[0]}
                watching={queue.length <= 1}
                onMoveComplete={() => setQueue((q) => q.slice(1))}
              />
              <OrbitControls />
            </Canvas>
          </div>

          <section className="rotation-section">
            <h2>Cube Movements</h2>
            {moveRow('')}
            <h3>Reverse Movements</h3>
            {moveRow("'")}
            <h3>Double Movements</h3>
            {moveRow('2')}
            <div className="action-buttons">
              <button onClick={scramble} disabled={queue.length > 0}>Scramble</button>
              <button onClick={reset}>Reset</button>
            </div>
          </section>
        </div>

        <section className="learning-section">
          <h2>Step {step + 1} of {STEPS.length}: {info.title}</h2>
          <p className="hold">White on top, Yellow on the bottom, Green in front.</p>

          <div className="lesson-box" key={step}>
            <div className="columns">
              <p>{info.text}</p>
              <div className="formulas">
                <h3>Formulas</h3>
                {info.options.map(([label, moves], i) => (
                  <div key={i} className="formula">
                    <span>{label}</span>
                    <b>{formula(moves)}</b>
                  </div>
                ))}
                <small>R' means hold Shift and press R. R2 means press R twice.</small>
              </div>
            </div>
            {step === STEPS.length - 1 && <p className="now">When all six faces match, the cube is solved!</p>}
          </div>

          <div className="lesson-buttons">
            <button disabled={step === 0} onClick={() => setStep(step - 1)}>Previous Step</button>
            <button disabled={step === STEPS.length - 1} onClick={() => setStep(step + 1)}>Next Step</button>
          </div>
        </section>
      </div>
    </div>
  );
}

export default App;