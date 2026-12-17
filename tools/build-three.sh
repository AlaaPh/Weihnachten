#!/usr/bin/env bash
# Rebuild assets/vendor/three.min.js: the one copy of three.js the course uses.
#
#     bash tools/build-three.sh
#
# The site has no build step and must also work when a page is opened straight from disk
# (file://), where ES modules do not load. So three.js is bundled ONCE, here, into a single
# classic script that defines window.THREE. Only assets/stage3d.js loads it (on demand);
# a module page never includes it itself.
#
# What goes in is the list of imports below: the core classes the stage uses, a generous set of
# geometries, curves and materials for the modules (reach them as Stage3D.THREE), and the two
# tables of the marching-cubes add-on. Everything else is left out by tree-shaking: no loaders,
# no animation system, no audio, no WebGPU renderer. To add something, add it to the list and
# run this script again.
#
# Needs Node 18 or newer and the npm registry. Nothing is installed into the repository:
# the work happens in a temporary folder, and both versions are pinned.
set -euo pipefail

THREE_VERSION=0.187.0
ESBUILD_VERSION=0.28.2

root="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
out="$root/assets/vendor"
work="$(mktemp -d)"
trap 'rm -rf "$work"' EXIT

cd "$work"
cat > package.json <<JSON
{ "name": "dlw-three-bundle", "private": true, "version": "1.0.0" }
JSON
npm install --silent --no-audit --no-fund --save-exact "three@$THREE_VERSION" "esbuild@$ESBUILD_VERSION"

cat > entry.js <<'JS'
// Everything the course may use from three.js. The bundle exposes exactly these names on
// window.THREE (esbuild --global-name=THREE).
export {
  // rendering
  WebGLRenderer, WebGLRenderTarget, Scene, PerspectiveCamera, OrthographicCamera, PMREMGenerator,
  Raycaster, Layers,
  // mathematics
  Vector2, Vector3, Vector4, Matrix3, Matrix4, Quaternion, Euler, Color, Box3, Sphere, Plane, Ray,
  Spherical, MathUtils,
  // objects
  Object3D, Group, Mesh, InstancedMesh, Line, LineSegments, LineLoop, Points,
  // geometry
  BufferGeometry, BufferAttribute, Float32BufferAttribute, Uint16BufferAttribute,
  Uint32BufferAttribute, InstancedBufferGeometry, InstancedBufferAttribute,
  BoxGeometry, SphereGeometry, CylinderGeometry, ConeGeometry, CapsuleGeometry, CircleGeometry,
  RingGeometry, PlaneGeometry, TorusGeometry, TubeGeometry, LatheGeometry, ExtrudeGeometry,
  ShapeGeometry, IcosahedronGeometry, OctahedronGeometry, TetrahedronGeometry,
  // curves and shapes
  Curve, CurvePath, Path, Shape, LineCurve3, CatmullRomCurve3, CubicBezierCurve3,
  QuadraticBezierCurve3,
  // materials
  Material, MeshStandardMaterial, MeshPhysicalMaterial, MeshBasicMaterial, MeshDepthMaterial,
  ShaderMaterial, RawShaderMaterial, ShadowMaterial, LineBasicMaterial, LineDashedMaterial,
  PointsMaterial,
  // lights
  DirectionalLight, HemisphereLight, AmbientLight, PointLight,
  // textures
  Texture, CanvasTexture, DataTexture, DepthTexture,
  // constants
  FrontSide, BackSide, DoubleSide,
  NoBlending, NormalBlending, AdditiveBlending, CustomBlending, AddEquation,
  ZeroFactor, OneFactor, SrcAlphaFactor, OneMinusSrcAlphaFactor,
  UnsignedByteType, UnsignedIntType, HalfFloatType, FloatType, RGBAFormat, DepthFormat,
  NearestFilter, LinearFilter, LinearMipmapLinearFilter, ClampToEdgeWrapping, RepeatWrapping,
  SRGBColorSpace, LinearSRGBColorSpace, NoToneMapping, NeutralToneMapping,
  BasicShadowMap, PCFShadowMap, VSMShadowMap, StaticDrawUsage, DynamicDrawUsage, GLSL3,
  REVISION,
} from "three";
// The two lookup tables of marching cubes (the class around them is not bundled).
export { edgeTable, triTable } from "three/addons/objects/MarchingCubes.js";
JS

mkdir -p "$out"
./node_modules/.bin/esbuild entry.js --bundle --format=iife --global-name=THREE --minify \
  --target=es2020 --legal-comments=none --log-level=warning \
  --banner:js="/*! three.js $THREE_VERSION (r${THREE_VERSION#0.}; ${THREE_VERSION%.*}) | (c) 2010-2026 three.js authors | MIT licence: see LICENSE-three.txt | a tree-shaken bundle built by tools/build-three.sh, do not edit */" \
  --outfile="$out/three.min.js"
cp node_modules/three/LICENSE "$out/LICENSE-three.txt"

printf 'built %s (%s bytes) from three@%s with esbuild@%s\n' \
  "assets/vendor/three.min.js" "$(wc -c < "$out/three.min.js" | tr -d ' ')" "$THREE_VERSION" "$ESBUILD_VERSION"
