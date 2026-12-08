import { normalize4, type Vec4 } from './math4d';

export type ShapeId =
  | 'tesseract'
  | 'pentachoron'
  | 'cell16'
  | 'cell24'
  | 'clifford-torus';

export interface Polytope4D {
  id: ShapeId;
  name: string;
  subtitle: string;
  vertices: Vec4[];
  edges: [number, number][];
}

function squaredDist4(a: Vec4, b: Vec4): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  const dz = a[2] - b[2];
  const dw = a[3] - b[3];
  return dx * dx + dy * dy + dz * dz + dw * dw;
}

/** Connects every pair of vertices whose squared distance matches targetSq within eps. */
function buildEdgesByDistance(
  vertices: Vec4[],
  targetSq: number,
  eps = 1e-4
): [number, number][] {
  const edges: [number, number][] = [];
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      if (Math.abs(squaredDist4(vertices[i], vertices[j]) - targetSq) <= eps) {
        edges.push([i, j]);
      }
    }
  }
  return edges;
}

/** 8-cell (Tesseract): 16 vertices, 32 edges, unit circumradius. */
function createTesseract(): Polytope4D {
  const vertices: Vec4[] = [];
  const s = 0.5; // 1 / sqrt(4) so |v| = 1
  for (let mask = 0; mask < 16; mask++) {
    vertices.push([
      mask & 1 ? s : -s,
      mask & 2 ? s : -s,
      mask & 4 ? s : -s,
      mask & 8 ? s : -s,
    ]);
  }
  const edges: [number, number][] = [];
  for (let i = 0; i < 16; i++) {
    for (let bit = 0; bit < 4; bit++) {
      const j = i ^ (1 << bit);
      if (i < j) edges.push([i, j]);
    }
  }
  return {
    id: 'tesseract',
    name: 'Tesseract (8-Cell)',
    subtitle: '4D hypercube — 8 cubic cells meeting at right angles.',
    vertices,
    edges,
  };
}

/** 5-cell (Pentachoron): 5 vertices, 10 edges, regular 4D simplex. */
function createPentachoron(): Polytope4D {
  const invSqrt5 = 1 / Math.sqrt(5);
  const raw: Vec4[] = [
    [1, 1, 1, -invSqrt5],
    [1, -1, -1, -invSqrt5],
    [-1, 1, -1, -invSqrt5],
    [-1, -1, 1, -invSqrt5],
    [0, 0, 0, 4 * invSqrt5],
  ];
  const vertices = raw.map(normalize4);
  const edges: [number, number][] = [];
  for (let i = 0; i < vertices.length; i++) {
    for (let j = i + 1; j < vertices.length; j++) {
      edges.push([i, j]);
    }
  }
  return {
    id: 'pentachoron',
    name: 'Pentachoron (5-Cell)',
    subtitle: 'Simplest regular 4D polytope — 5 tetrahedral cells.',
    vertices,
    edges,
  };
}

/** 16-cell (Orthoplex / Hyperoctahedron): 8 vertices, 24 edges. */
function createCell16(): Polytope4D {
  const vertices: Vec4[] = [
    [1, 0, 0, 0],
    [-1, 0, 0, 0],
    [0, 1, 0, 0],
    [0, -1, 0, 0],
    [0, 0, 1, 0],
    [0, 0, -1, 0],
    [0, 0, 0, 1],
    [0, 0, 0, -1],
  ];
  // Adjacent vertices are orthogonal (squared distance = 2)
  const edges = buildEdgesByDistance(vertices, 2);
  return {
    id: 'cell16',
    name: '16-Cell (Orthoplex)',
    subtitle: '4D dual of the tesseract — 16 tetrahedral cells.',
    vertices,
    edges,
  };
}

/** 24-cell (Icositetrachoron): 24 vertices, 96 edges — uniquely 4D self-dual polytope. */
function createCell24(): Polytope4D {
  const vertices: Vec4[] = [];
  const s = Math.SQRT1_2; // 1 / sqrt(2) so |v| = 1
  for (let a = 0; a < 4; a++) {
    for (let b = a + 1; b < 4; b++) {
      for (const sa of [-s, s]) {
        for (const sb of [-s, s]) {
          const v: Vec4 = [0, 0, 0, 0];
          v[a] = sa;
          v[b] = sb;
          vertices.push(v);
        }
      }
    }
  }
  // Nearest neighbors on unit sphere have squared distance = 1
  const edges = buildEdgesByDistance(vertices, 1);
  return {
    id: 'cell24',
    name: '24-Cell',
    subtitle: 'Self-dual regular polytope with no 3D equivalent.',
    vertices,
    edges,
  };
}

/** Clifford Torus: flat 2D torus embedded on the unit 3-sphere S^3 in R^4. */
function createCliffordTorus(uSteps = 16, vSteps = 12): Polytope4D {
  const vertices: Vec4[] = [];
  const edges: [number, number][] = [];
  const r = Math.SQRT1_2;

  for (let i = 0; i < uSteps; i++) {
    const u = (i / uSteps) * Math.PI * 2;
    const cu = Math.cos(u) * r;
    const su = Math.sin(u) * r;
    for (let j = 0; j < vSteps; j++) {
      const v = (j / vSteps) * Math.PI * 2;
      vertices.push([cu, su, Math.cos(v) * r, Math.sin(v) * r]);
    }
  }

  for (let i = 0; i < uSteps; i++) {
    const nextI = (i + 1) % uSteps;
    for (let j = 0; j < vSteps; j++) {
      const nextJ = (j + 1) % vSteps;
      const idx = i * vSteps + j;
      edges.push([idx, nextI * vSteps + j]);
      edges.push([idx, i * vSteps + nextJ]);
    }
  }

  return {
    id: 'clifford-torus',
    name: 'Clifford Torus',
    subtitle: 'Flat torus embedded symmetrically on a 4D hypersphere.',
    vertices,
    edges,
  };
}

const SHAPE_CACHE: Record<ShapeId, Polytope4D> = {
  tesseract: createTesseract(),
  pentachoron: createPentachoron(),
  cell16: createCell16(),
  cell24: createCell24(),
  'clifford-torus': createCliffordTorus(),
};

export function getShape4D(id: ShapeId): Polytope4D {
  return SHAPE_CACHE[id];
}
