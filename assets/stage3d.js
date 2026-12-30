// Stage3D: the shared 3D stage of the DLW course.
//
// A page includes ONLY this file (after assets/common.js). It loads the three.js bundle
// (assets/vendor/three.min.js) by itself, on demand, and gives the page a small kit for scenes of
// direct laser writing: a substrate, a volume of liquid resist, a laser with its real cone, written
// lines with the cross-section of a voxel, a dose isosurface, labels and a scale bar.
//
//     const stage = await Stage3D.create(canvas, { size: [12, 4], target: [0, 0, 1.5] });
//     stage.substrate({ shape: "disc", size: 12 });
//     const lines = stage.lines({ width: 0.26, height: 0.62 });
//     lines.add([-2, 0, 0.31], [2, 0, 0.31]);
//     stage.onFrame((t) => { lines.setProgress(t); });
//
// The reference, with every function, two complete examples and the rules, is assets/ENGINE.md.
//
// The conventions:
//   * z is the optical axis and points up. Lengths are in the unit the page chooses (micrometres
//     unless it says otherwise); the scale bar follows.
//   * The canvas is transparent: the dark stage of the look (the .animation box) shows through.
//   * It behaves like Anim.loop of assets/common.js: a <button data-play> in the same .animation
//     toggles Pause/Play, it starts paused under prefers-reduced-motion, rests while scrolled out
//     of view, and draws a frame only when something changed.
//   * Without WebGL, Stage3D.create resolves to a stub with the same methods that does nothing,
//     and the canvas shows a short notice. Nothing is written to the console as an error.
(function () {
  "use strict";

  const SELF = document.currentScript ? document.currentScript.src : "";
  const THREE_URL = SELF ? new URL("vendor/three.min.js", SELF).href : "assets/vendor/three.min.js";
  let T = null; // window.THREE, once the bundle has loaded

  // ------------------------------------------------------------------ the look
  // The colours of the course. The first group are tokens of assets/style.css and are read from
  // the page (see readTokens), so a change there arrives here; the values below are the
  // fallback. The second group belongs to the 3D pictures and is defined here, once.
  const LOOK = {
    stage: "#0a0d1b",        // --stage   the dark background every animation sits on
    laser: "#ff2e5f",        // --laser   the laser, the only red thing
    glow: "#ff7a9a",         // --glow    its halo
    resist: "#f2c94c",       // --resist  liquid photoresist (amber), always at low opacity
    accent: "#8f97ff",       // --accent
    ink: "#eceef8",          // --ink
    mute: "#9ba2c4",         // --mute

    polymer: "#ffb84a",      // written polymer: the honey of the Blender pictures (assets/renders), stronger than in reality
    polymerShade: "#7078e8", // the cool light that fills its shade
    hot: "#ffeef2",          // resist the focus has just exposed: pink-white
    latent: "#ffa63d",       // exposed but still inside the liquid resist: a clear, warm amber
    glass: "#9caed8",        // glass: a faint cool blue
    gold: [1.0, 0.766, 0.336],     // metals: the reflectance at normal incidence, linear RGB
    silver: [0.972, 0.96, 0.915],
    silicon: [0.33, 0.34, 0.4],
  };
  const TOKENS = { stage: "--stage", laser: "--laser", glow: "--glow", resist: "--resist", accent: "--accent", ink: "--ink", mute: "--mute" };
  let tokensRead = false;
  // Like Anim.color: the look defines its colours with light-dark(), so the browser resolves them
  // on a hidden element; a stage is dark in both themes, so it is always the dark value.
  function readTokens() {
    if (tokensRead || !document.body) return;
    tokensRead = true;
    const rootStyle = getComputedStyle(document.documentElement);
    Object.keys(TOKENS).forEach(function (key) {
      if (!rootStyle.getPropertyValue(TOKENS[key]).trim()) return; // the page has no such token
      const probe = document.createElement("span");
      probe.style.cssText = "display:none;color-scheme:dark;color:var(" + TOKENS[key] + ")";
      document.body.appendChild(probe);
      const m = getComputedStyle(probe).color.match(/rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/);
      probe.remove();
      if (m) LOOK[key] = "#" + [m[1], m[2], m[3]].map(function (v) { return (+v).toString(16).padStart(2, "0"); }).join("");
    });
  }
  // A colour of the look as three.js wants it (linear RGB inside the renderer).
  function color(c) {
    if (c && c.isColor) return c.clone();
    if (Array.isArray(c)) return new T.Color().setRGB(c[0], c[1], c[2]);
    return new T.Color(LOOK[c] || c);
  }

  // ------------------------------------------------------------------ small helpers
  const clamp = function (v, lo, hi) { return Math.min(hi, Math.max(lo, v)); };
  const RAD = Math.PI / 180;
  const v3 = function (p) { return p && p.isVector3 ? p : new T.Vector3(p[0], p[1], p[2] || 0); };
  const pick = function (v, fallback) { return v === undefined || v === null ? fallback : v; };

  // The half angle of the light cone of an objective, in degrees: NA = n sin(angle).
  // NA 1.4 in oil, glass or resist (n = 1.52): 67.1 degrees. NA 0.5 in air: 30 degrees.
  function coneAngle(na, n) { return Math.asin(clamp(na / (n || 1), 0, 1)) / RAD; }

  // The size of the focal volume of two-photon excitation: the full width at half maximum of the
  // SQUARED intensity, across and along the optical axis, after W. R. Zipfel, R. M. Williams,
  // W. W. Webb, Nat. Biotechnol. 21, 1369 (2003), in the units of the wavelength. It is an
  // estimate of the focus, not of what hardens: the hardened voxel also depends on how far the
  // dose is above the threshold (module 4). For NA 1.4 in n = 1.52 at 780 nm it gives
  // 0.22 x 0.53 um.
  // The default of stage.laser and of stage.lines, 0.26 x 0.62 um, is NOT this estimate: it is the
  // size at which the course draws a hardened line at NA 1.4 (modules 1 and 15, the home page), a
  // drawing value without a measured source. It lies inside "about 0.2 x 0.6 um" (AGENTS.md) and
  // close to the full width at 1/e of the same formula (0.26 x 0.63 um). Never call it a width at
  // half maximum.
  function voxelSize(o) {
    const na = o.na, n = o.n || 1, lambda = pick(o.wavelength, 0.78);
    const k = 2 * Math.sqrt(Math.LN2); // from the 1/e radius of a Gaussian to its full width at half maximum
    const wxy = na <= 0.7 ? (0.32 * lambda) / (Math.SQRT2 * na) : (0.325 * lambda) / (Math.SQRT2 * Math.pow(na, 0.91));
    const wz = ((0.532 * lambda) / Math.SQRT2) / (n - Math.sqrt(Math.max(n * n - na * na, 1e-9)));
    return [k * wxy, k * wz];
  }

  // ------------------------------------------------------------------ loading three.js, and WebGL
  let loading = null;
  function loadThree() {
    if (window.THREE && window.THREE.WebGLRenderer) return Promise.resolve(window.THREE);
    if (!loading) {
      loading = new Promise(function (resolve, reject) {
        const s = document.createElement("script");
        s.src = THREE_URL;
        s.async = true;
        s.onload = function () { if (window.THREE) resolve(window.THREE); else reject(new Error("three.js did not start")); };
        s.onerror = function () { reject(new Error("three.js could not be loaded from " + THREE_URL)); };
        document.head.appendChild(s);
      });
    }
    return loading;
  }
  // three.js writes console.error when it cannot get a context, and the site's check fails a page
  // on any console error. So the question is asked here, quietly, on a throw-away canvas.
  let webgl = null;
  function hasWebGL() {
    if (webgl !== null) return webgl;
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      webgl = !!gl;
      const lose = gl && gl.getExtension("WEBGL_lose_context");
      if (lose) lose.loseContext(); // a page may hold only a handful of contexts: give this one back
    } catch (e) { webgl = false; }
    return webgl;
  }

  // ------------------------------------------------------------------ materials
  // Every surface is a physically based material lit by the studio below. A factory makes a new
  // material each time: Stage3D.materials.gold({ roughness: 0.4 }). A stage also takes the bare
  // name or the factory itself: stage.mesh(geometry, "gold").
  //
  // Glass and liquid resist are clear bodies: you see through them, and yet their surface mirrors
  // the lamps at full strength. A plain transparent material cannot do that (its reflections fade
  // with its opacity), so "glassy" rewrites the last step of the shader: the body is blended in by
  // its opacity, more at grazing angles (the rim that makes a volume readable), and the
  // reflections are added on top.
  function glassy(material, rim, mirror, tint, deep) {
    material.transparent = true;
    material.depthWrite = false;
    material.premultipliedAlpha = true; // the colour below is already multiplied by its coverage
    material.side = T.DoubleSide;       // three.js then draws the far faces first, the near ones second
    material.userData.glassy = { value: 1 }; // stage.resist().setOpacity scales the body with this
    const body = material.userData.glassy;
    material.onBeforeCompile = function (shader) {
      shader.uniforms.uBody = body;
      shader.fragmentShader = shader.fragmentShader
        .replace("void main() {", "uniform float uBody;\nvoid main() {")
        .replace("#include <opaque_fragment>", [
          "float gFacing = saturate( abs( dot( normal, normalize( vViewPosition ) ) ) );",
          "float gBody = saturate( diffuseColor.a * uBody * ( 1.0 + " + rim.toFixed(2) + " * pow( 1.0 - gFacing, 3.0 ) ) );",
          "vec3 gMirror = min( totalSpecular * " + mirror.toFixed(2) + ", vec3( 1.6 ) ) * min( 1.0, uBody * 4.0 );   // (a lamp in it is white, and no brighter)",
          "// a clear body has the colour of what it lets through, whatever the lamps do: mostly its own",
          "// colour, with a little of the light on it so that its faces differ",
          "// (" + tint.toFixed(2) + ": the picture is mixed in linear light, where a pale colour at a tenth of",
          "// full coverage would look far denser than the same on a web page)",
          "// a deep liquid swallows light: its colour gets more saturated, as tea does in a full glass",
          "vec3 gDeep = pow( max( diffuseColor.rgb, vec3( 0.0 ) ), vec3( " + pick(deep, 1).toFixed(2) + " ) );",
          "vec3 gTint = mix( gDeep, totalDiffuse * gDeep, 0.35 ) * " + tint.toFixed(2) + " + totalEmissiveRadiance;",
          "gl_FragColor = vec4( gTint * gBody + gMirror, saturate( gBody + max( gMirror.r, max( gMirror.g, gMirror.b ) ) ) );",
        ].join("\n"))
        .replace("#include <premultiplied_alpha_fragment>", "");
    };
    material.customProgramCacheKey = function () { return "s3d-glassy-" + [rim, mirror, tint, deep].join("-"); };
    return material;
  }
  // Written polymer is a clear, slightly milky solid. Three things tell the eye so, and this adds
  // them to a physically based material, just before its last step:
  //   * light goes in at the lit side and comes out around the corner: the shaded side is not dead;
  //   * against the light it glows, most where it is thin;
  //   * its edges are bright, as in an electron micrograph (more electrons leave a tilted surface).
  // `shade(shader)` is for onBeforeCompile; Stage3D.shade offers it to materials made elsewhere.
  function shade(shader) {
    shader.fragmentShader = shader.fragmentShader.replace("#include <opaque_fragment>", [
      "#if NUM_DIR_LIGHTS > 0",
      "{",
      "  vec3 sV = normalize( vViewPosition ), sL = directionalLights[ 0 ].direction, sC = directionalLights[ 0 ].color;",
      "  float sN = dot( normal, sL ), sF = 1.0 - saturate( abs( dot( normal, sV ) ) );",
      "  float sWrap = max( 0.0, ( sN + 0.6 ) / 2.56 ) - max( 0.0, sN ) / 1.6;",
      "  float sThrough = pow( saturate( dot( sV, - normalize( sL + normal * 0.45 ) ) ), 3.0 );",
      "  vec3 sBody = diffuseColor.rgb * ( 1.0 - metalnessFactor ) * RECIPROCAL_PI;",
      "  outgoingLight = outgoingLight * mix( 0.86, 1.0, metalnessFactor ) + totalSpecular * 1.6 * ( 1.0 - metalnessFactor );",
      "  outgoingLight += sBody * sC * ( max( 0.0, sWrap ) * vec3( 0.95, 0.70, 0.42 ) + sThrough * vec3( 2.2, 1.35, 0.6 ) );",
      "  outgoingLight += ( sBody * 0.7 + vec3( 0.10 ) * ( 1.0 - metalnessFactor ) ) * vec3( 1.25, 1.0, 0.72 ) * 1.5 * sF * sF * sF * ( 0.35 + 0.65 * saturate( 0.5 + 0.5 * normal.y ) );",
      "#ifdef ENVMAP_TYPE_PMREM",
      "  // a clear body: part of what one sees is the room behind it, bent by n = 1.52 at the near",
      "  // surface (one bend only, the far surface is left out) and coloured by its way through",
      "  float sClear = 0.85 * ( 1.0 - metalnessFactor );",
      "  // (the lamps are not infinitely far away: a large flat face sees them change from end to end)",
      "  vec3 sBent = transformDirectionByInverseViewMatrix( normalize( refract( - sV, normal, 1.0 / 1.52 ) - vec3( sV.xy * 2.2, 0.0 ) ), viewMatrix );",
      "  vec3 sSeen = min( textureLod( envMap, envMapRotation * sBent, roughnessToMip( 0.12 ) ).rgb + textureLod( envMap, envMapRotation * vec3( sBent.xy, - sBent.z ), roughnessToMip( 0.3 ) ).rgb * 0.5, vec3( 2.4 ) );",
      "  vec3 sTint = pow( max( diffuseColor.rgb, vec3( 0.0 ) ), vec3( 0.7 + 1.1 * ( 1.0 - sF ) ) );",
      "  vec3 sLit = sTint * ( sSeen * 2.4 + vec3( 0.16 ) + sC * sThrough * 0.5 + 0.8 * sF * sF ) + totalDiffuse * 0.16;",
      "  // a body is never as bright as a lamp: above 0.4 its light rises ever more slowly, and its hue stays",
      "  float sTop = max( sLit.r, max( sLit.g, sLit.b ) );",
      "  if ( sTop > 0.4 ) sLit *= ( 0.4 + 0.42 * ( 1.0 - exp( ( 0.4 - sTop ) / 0.9 ) ) ) / sTop;",
      "  outgoingLight = mix( outgoingLight, sLit + min( totalSpecular * 2.2, vec3( 1.6 ) ), sClear );",
      "#endif",
      "}",
      "#endif",
      "#include <opaque_fragment>",
    ].join("\n"));
    return shader;
  }
  function pearl(material) {
    material.onBeforeCompile = shade;
    material.customProgramCacheKey = function () { return "s3d-pearl"; };
    return material;
  }
  function standard(base, o) { return new T.MeshStandardMaterial(Object.assign(base, o || {})); }
  const materials = {
    // Written and developed polymer: honey, a little translucent (see shade above). The cool
    // tone in its shade comes from the light of the studio, not from the material.
    polymer(o) { return pearl(standard({ color: color("polymer"), roughness: 0.26, metalness: 0 }, o)); },
    // Exposed resist that still sits in the liquid: its refractive index differs from the liquid's
    // by a few hundredths only, so it is faint.
    latent(o) { return standard({ color: color("latent"), roughness: 0.9, metalness: 0, envMapIntensity: 0.5 }, o); },
    glass(o) { return glassy(standard({ color: color("glass"), roughness: 0.06, metalness: 0, opacity: 0.1 }, o), 2.6, 0.5, 0.2); },
    resist(o) { return glassy(standard({ color: color("resist"), roughness: 0.03, metalness: 0, opacity: 0.016 }, o), 4.0, 0.2, 0.5, 1.2); },
    gold(o) { return standard({ color: color(LOOK.gold), roughness: 0.27, metalness: 1 }, o); },
    silver(o) { return standard({ color: color(LOOK.silver), roughness: 0.22, metalness: 1 }, o); },
    // A polished wafer: a dark, slightly blue mirror.
    silicon(o) { return standard({ color: color(LOOK.silicon), roughness: 0.2, metalness: 1 }, o); },
  };
  Object.keys(materials).forEach(function (name) {
    const make = materials[name];
    materials[name] = function (o) {
      if (!T && !hasWebGL()) return blackHole(); // the stage is a stub (see "without WebGL"): so is its material
      if (!T) throw new Error("Stage3D.materials can be used once Stage3D.create() has resolved");
      const m = make(o);
      m.name = name;
      return m;
    };
    materials[name].materialName = name;
  });

  // ------------------------------------------------------------------ the studio
  // What the surfaces mirror, and the soft light they are lit by: a dark room in the colours of
  // the look, with a large soft lamp above and to the left (the key), a violet wall opposite (the
  // shade of the polymer) and a narrow lamp behind (a rim on edges). It is drawn once into a
  // small cube map and blurred for rough surfaces (three.js calls this a PMREM). z is up.
  function studio(renderer) {
    const room = new T.Scene();
    const lamp = function (rgb, power, size, at) {
      const m = new T.Mesh(new T.BoxGeometry(size[0], size[1], size[2]),
        new T.MeshBasicMaterial({ color: new T.Color().setRGB(rgb[0] * power, rgb[1] * power, rgb[2] * power) }));
      m.position.set(at[0], at[1], at[2]);
      m.lookAt(0, 0, 0);
      room.add(m);
    };
    // the walls: a sphere seen from inside, nearly black below, a dim violet horizon, a dim cool
    // grey above. They stay dark on purpose: what makes a surface look real is the contrast between
    // a few bright lamps and a dark room.
    const dome = new T.SphereGeometry(40, 32, 16);
    dome.rotateX(Math.PI / 2); // the poles of the sphere onto the z axis
    const p = dome.attributes.position, tone = new Float32Array(p.count * 3);
    const violet = color("polymerShade").multiplyScalar(0.1), navy = color("stage"), top = new T.Color().setRGB(0.2, 0.24, 0.36), c = new T.Color();
    for (let i = 0; i < p.count; i++) {
      const up = p.getZ(i) / 40; // -1 below, 0 at the horizon, 1 above
      if (up < 0) c.copy(violet).lerp(navy, Math.min(1, -up * 1.6));
      else c.copy(violet).lerp(top, Math.pow(up, 0.8));
      tone[i * 3] = c.r; tone[i * 3 + 1] = c.g; tone[i * 3 + 2] = c.b;
    }
    dome.setAttribute("color", new T.BufferAttribute(tone, 3));
    room.add(new T.Mesh(dome, new T.MeshBasicMaterial({ vertexColors: true, side: T.BackSide })));
    lamp([1.0, 0.97, 0.92], 11, [20, 13, 0.5], [-12, -14, 30]);  // the key: a large soft box, a little warm
    lamp([0.70, 0.80, 1.0], 15, [1.6, 26, 0.5], [18, 19, 19]);   // the rim: a narrow cool strip, behind on the right
    lamp([0.62, 0.70, 1.0], 8, [1.4, 22, 0.5], [-24, 12, 19]);    // a second strip, behind on the left
    lamp([0.44, 0.47, 0.91], 1.5, [26, 10, 0.5], [26, -14, 3]);  // the fill: the violet of the shade
    const pmrem = new T.PMREMGenerator(renderer);
    const target = pmrem.fromScene(room, 0.035, 0.1, 100);
    pmrem.dispose();
    room.traverse(function (obj) { if (obj.isMesh) { obj.geometry.dispose(); obj.material.dispose(); } });
    return target;
  }

  // ------------------------------------------------------------------ the picture, pass by pass
  // A frame is made in four steps (before them, the mirror image in dry glass: Stage._reflect):
  //   1. the scene, into an off-screen picture with a wide brightness range and 4x anti-aliasing,
  //      and the shade in its crevices;
  //   2. the laser light, added on top by a shader that knows the depth of the scene
  //      (so a rod hides the light behind it, and not the light in front of it);
  //   3. the glow (bloom): what is brighter than white is blurred over its surroundings;
  //   4. the result, squeezed into the range of a screen (tone mapping) and drawn on the canvas,
  //      which stays transparent wherever there is nothing.
  const PASS_VERTEX = "varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4( position.xy, 0.0, 1.0 ); }";

  const COPY_FRAGMENT = "uniform sampler2D tMap; varying vec2 vUv; void main() { gl_FragColor = texture2D( tMap, vUv ); }";

  // The shade of crevices (ambient occlusion). Where a surface point is surrounded by other
  // surfaces, less of the light of the room reaches it. For every pixel, twelve neighbours on a
  // spiral are looked up in the depth of the scene; those that stand above the surface shade it.
  // Drawn at half the size and smoothed when it is laid over the picture (COMBINE).
  const SHADE_FRAGMENT = [
    "uniform sampler2D tDepth; uniform mat4 uProj; uniform mat4 uProjInv; uniform float uRadius; uniform vec2 uTexel;",
    "varying vec2 vUv;",
    "// the middle of the depth sample at this place: this picture is half as wide, so without it every reading would fall between two samples",
    "vec2 sampled( vec2 uv ) { return ( floor( uv / uTexel ) + 0.5 ) * uTexel; }",
    "vec3 place( vec2 uv, float depth ) { vec4 v = uProjInv * vec4( vec3( uv, depth ) * 2.0 - 1.0, 1.0 ); return v.xyz / v.w; }",
    "void main() {",
    "  vec2 at = sampled( vUv );",
    "  float depth = texture2D( tDepth, at ).x;",
    "  if ( depth >= 1.0 ) { gl_FragColor = vec4( 1.0 ); return; }",
    "  vec3 p = place( at, depth );",
    "  // the normal, from the nearer neighbour on each side, so that edges stay clean",
    "  float dl = texture2D( tDepth, at - vec2( uTexel.x, 0.0 ) ).x, dr = texture2D( tDepth, at + vec2( uTexel.x, 0.0 ) ).x;",
    "  float dd = texture2D( tDepth, at - vec2( 0.0, uTexel.y ) ).x, du = texture2D( tDepth, at + vec2( 0.0, uTexel.y ) ).x;",
    "  vec3 px = abs( dl - depth ) < abs( dr - depth ) ? p - place( at - vec2( uTexel.x, 0.0 ), dl ) : place( at + vec2( uTexel.x, 0.0 ), dr ) - p;",
    "  vec3 py = abs( dd - depth ) < abs( du - depth ) ? p - place( at - vec2( 0.0, uTexel.y ), dd ) : place( at + vec2( 0.0, uTexel.y ), du ) - p;",
    "  vec3 n = normalize( cross( px, py ) );",
    "  float turn = 6.2831853 * fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) );",
    "  vec4 c = uProj * vec4( p, 1.0 );",
    "  vec2 reach = 0.5 * uRadius * vec2( uProj[ 0 ][ 0 ], uProj[ 1 ][ 1 ] ) / c.w;",
    "  float sum = 0.0;",
    "  for ( int i = 0; i < 12; i ++ ) {",
    "    float k = ( float( i ) + 0.5 ) / 12.0, a = turn + float( i ) * 2.3999632;",
    "    vec2 uv = sampled( at + reach * k * vec2( cos( a ), sin( a ) ) );",
    "    vec3 v = place( uv, texture2D( tDepth, uv ).x ) - p;",
    "    float d2 = dot( v, v ), rise = dot( v, n ) / sqrt( d2 + 1.0e-12 );",
    "    sum += max( 0.0, rise - 0.12 ) * smoothstep( 0.0, 1.0, uRadius * uRadius / ( d2 + 1.0e-12 ) * 0.7 );",
    "  }",
    "  float open = clamp( 1.0 - sum / 12.0 * 2.1, 0.0, 1.0 );",
    "  gl_FragColor = vec4( vec3( open * open ), 1.0 );",
    "}",
  ].join("\n");
  const COMBINE_FRAGMENT = [
    "uniform sampler2D tMap; uniform sampler2D tShade; uniform vec2 uTexel; varying vec2 vUv;",
    "void main() {",
    "  vec4 c = texture2D( tMap, vUv );",
    "  float s = 0.25 * ( texture2D( tShade, vUv + uTexel * vec2( -1.0, -1.0 ) ).r + texture2D( tShade, vUv + uTexel * vec2( 1.0, -1.0 ) ).r",
    "    + texture2D( tShade, vUv + uTexel * vec2( -1.0, 1.0 ) ).r + texture2D( tShade, vUv + uTexel * vec2( 1.0, 1.0 ) ).r );",
    "  // what shines by itself is not shaded; the shade keeps a little of the violet of the look",
    "  s = mix( s, 1.0, smoothstep( 1.2, 3.0, max( c.r, max( c.g, c.b ) ) ) );",
    "  gl_FragColor = vec4( c.rgb * mix( vec3( 0.10, 0.12, 0.2 ), vec3( 1.0 ), s ), c.a );",
    "}",
  ].join("\n");

  // The laser. For every pixel the shader follows the line of sight through the scene and adds
  // up the light it meets, from the eye to the first solid surface (tDepth):
  //   * the focus: a Gaussian ellipsoid, elongated along the optical axis like the voxel. Its
  //     integral along a straight line has a closed form (an error function).
  //   * the cone: straight pieces, one per medium, each with the half angle asin(NA / n) of its
  //     medium, and one more piece past the focus where the light spreads out again. The cone is
  //     filled evenly, as the light of an overfilled objective is, with slightly brighter edges
  //     so that its angle can be read.
  // What is NOT to scale is the brightness: in reality the light of the cone is thousands of times
  // weaker than in the focus; here it fades gently so that the cone can be seen at all.
  const LASER_FRAGMENT = [
    "uniform sampler2D tDepth;",
    "uniform mat4 uProjInv; uniform mat4 uCamWorld;",
    "uniform vec3 uFocus;      // where the focus is",
    "uniform vec3 uAxis;       // unit vector from the focus towards the objective",
    "uniform vec3 uColor;      // the colour of the laser",
    "uniform vec3 uVox;        // the radii of the glowing ellipsoid",
    "uniform float uCore;      // how bright its centre is (1 is white on the screen)",
    "uniform float uBeam;      // how bright the cone is next to the focus",
    "uniform float uWaist;     // the cone is never drawn thinner than this",
    "uniform float uLength;    // the cone is drawn this far towards the objective ...",
    "uniform float uBeyond;    // ... and this far past the focus",
    "uniform float uFade;      // from this share of the length on it fades out (1: it ends sharply)",
    "uniform float uFalloff;   // how fast the cone gets fainter away from the focus",
    "uniform vec4 uPiece[4];   // per piece: tan(half angle) squared, apex, start and end along the axis",
    "uniform int uPieces;",
    "varying vec2 vUv;",
    "vec3 world( float depth ) {",
    "  vec4 v = uProjInv * vec4( vUv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0 );",
    "  return ( uCamWorld * vec4( v.xyz / v.w, 1.0 ) ).xyz;",
    "}",
    "float erf( float x ) {    // Abramowitz and Stegun 7.1.26, good to 1.5e-7",
    "  float a = abs( x ), t = 1.0 / ( 1.0 + 0.3275911 * a );",
    "  float y = 1.0 - ( ( ( ( 1.061405429 * t - 1.453152027 ) * t + 1.421413741 ) * t - 0.284496736 ) * t + 0.254829592 ) * t * exp( - a * a );",
    "  return x < 0.0 ? - y : y;",
    "}",
    "void main() {",
    "  float depth = texture2D( tDepth, vUv ).x;",
    "  vec3 ro = world( 0.0 ), rd = normalize( world( 1.0 ) - ro );",
    "  float tMax = depth >= 1.0 ? 1.0e9 : dot( world( depth ) - ro, rd );",
    "  vec3 o = ro - uFocus;",
    "",
    "  // the focus",
    "  vec3 os = o / uVox, ds = rd / uVox;",
    "  float len = length( ds ), t0 = - dot( os, ds ) / ( len * len );",
    "  float miss = max( dot( os, os ) - len * len * t0 * t0, 0.0 );   // squared distance of the line from the centre",
    "  float seen = 0.5 * ( erf( len * ( tMax - t0 ) ) + erf( len * t0 ) ); // the part of it in front of the scene",
    "  float core = uCore * exp( - miss ) * seen / ( len * uVox.x );",
    "",
    "  // the cone",
    "  float so = dot( o, uAxis ), sd = dot( rd, uAxis );",
    "  vec3 op = o - so * uAxis, dp = rd - sd * uAxis;",
    "  float beam = 0.0;",
    "  for ( int k = 0; k < 4; k ++ ) {",
    "    if ( k >= uPieces ) break;",
    "    vec4 pc = uPiece[ k ];",
    "    float ta = 0.0, tb = tMax;",
    "    if ( abs( sd ) < 1.0e-5 ) { if ( so < pc.z || so > pc.w ) continue; }",
    "    else { float t1 = ( pc.z - so ) / sd, t2 = ( pc.w - so ) / sd; ta = max( ta, min( t1, t2 ) ); tb = min( tb, max( t1, t2 ) ); }",
    "    if ( tb <= ta ) continue;",
    "    // inside the cone means f(t) = A t^2 + B t + C <= 0",
    "    float h = so - pc.y;",
    "    float A = dot( dp, dp ) - pc.x * sd * sd;",
    "    float B = 2.0 * ( dot( op, dp ) - pc.x * h * sd );",
    "    float C = dot( op, op ) - pc.x * h * h;",
    "    if ( abs( A ) < 1.0e-7 ) A = 1.0e-7;",
    "    float disc = B * B - 4.0 * A * C;",
    "    // one stretch of the line is inside (a cone of one medium is convex); u0..u1 and, for a line",
    "    // steeper than the cone, possibly w0..w1 instead",
    "    float u0 = ta, u1 = tb, w0 = 0.0, w1 = 0.0;",
    "    if ( disc <= 0.0 ) { if ( A > 0.0 ) continue; }",
    "    else {",
    "      float q = sqrt( disc ), r1 = ( - B - q ) / ( 2.0 * A ), r2 = ( - B + q ) / ( 2.0 * A );",
    "      float lo = min( r1, r2 ), hi = max( r1, r2 );",
    "      if ( A > 0.0 ) { u0 = max( ta, lo ); u1 = min( tb, hi ); }",
    "      else { u1 = min( tb, lo ); w0 = max( ta, hi ); w1 = tb; }",
    "    }",
    "    for ( int part = 0; part < 2; part ++ ) {",
    "      float a = part == 0 ? u0 : w0, b = part == 0 ? u1 : w1;",
    "      if ( b <= a ) continue;",
    "      float dt = ( b - a ) / 8.0;",
    "      for ( int i = 0; i < 8; i ++ ) {",
    "        float t = a + ( float( i ) + 0.5 ) * dt;",
    "        float s = so + t * sd;",
    "        float radius = max( sqrt( pc.x ) * abs( s - pc.y ), uWaist );",
    "        float rho = min( length( op + t * dp ) / radius, 1.0 );",
    "        // how bright a line straight across the cone would be at this distance from the focus",
    "        float far = s > 0.0 ? s / uLength : - s / uBeyond;",
    "        float across = pow( 1.0 + 14.0 * abs( s ) / uLength, - uFalloff ) * ( 1.0 - smoothstep( s > 0.0 ? uFade : 0.45, 1.0001, far ) );",
    "        beam += across * ( 0.55 + 1.15 * rho * rho * rho * rho ) / ( 2.0 * radius ) * dt;",
    "      }",
    "    }",
    "  }",
    "  // a bright centre goes towards white, as an overexposed laser spot does",
    "  vec3 light = uColor * ( core + uBeam * beam ) + vec3( 1.0, 0.86, 0.9 ) * 0.22 * core * core / ( 1.0 + core );",
    "  // towards the edge of the picture the cone fades out, so that it never ends in a hard line",
    "  vec2 rim = smoothstep( vec2( 0.0 ), vec2( 0.07, 0.12 ), min( vUv, 1.0 - vUv ) );",
    "  gl_FragColor = vec4( light * mix( rim.x * rim.y, 1.0, min( 1.0, core ) ), 0.0 );",
    "}",
  ].join("\n");

  // The glow. First step: keep what is brighter than white, at half the size.
  const BRIGHT_FRAGMENT = [
    "uniform sampler2D tMap; uniform vec2 uTexel; uniform float uThreshold;",
    "varying vec2 vUv;",
    "void main() {",
    "  vec3 c = 0.25 * ( texture2D( tMap, vUv + uTexel * vec2( -1.0, -1.0 ) ).rgb + texture2D( tMap, vUv + uTexel * vec2( 1.0, -1.0 ) ).rgb",
    "    + texture2D( tMap, vUv + uTexel * vec2( -1.0, 1.0 ) ).rgb + texture2D( tMap, vUv + uTexel * vec2( 1.0, 1.0 ) ).rgb );",
    "  float peak = max( c.r, max( c.g, c.b ) );",
    "  float knee = 0.5 * uThreshold;",
    "  float soft = clamp( peak - uThreshold + knee, 0.0, 2.0 * knee );",
    "  soft = soft * soft / ( 4.0 * knee + 1.0e-4 );",
    "  gl_FragColor = vec4( c * max( soft, peak - uThreshold ) / max( peak, 1.0e-4 ), 1.0 );",
    "}",
  ].join("\n");
  // Then halve it again and again (each step blurs), ...
  const DOWN_FRAGMENT = [
    "uniform sampler2D tMap; uniform vec2 uTexel; varying vec2 vUv;",
    "void main() {",
    "  vec3 c = texture2D( tMap, vUv ).rgb * 4.0;",
    "  c += texture2D( tMap, vUv + uTexel * vec2( -1.0, -1.0 ) ).rgb + texture2D( tMap, vUv + uTexel * vec2( 1.0, -1.0 ) ).rgb;",
    "  c += texture2D( tMap, vUv + uTexel * vec2( -1.0, 1.0 ) ).rgb + texture2D( tMap, vUv + uTexel * vec2( 1.0, 1.0 ) ).rgb;",
    "  gl_FragColor = vec4( c / 8.0, 1.0 );",
    "}",
  ].join("\n");
  // ... and add the small pictures back up into the large ones: a soft halo with a bright centre.
  const UP_FRAGMENT = [
    "uniform sampler2D tMap; uniform vec2 uTexel; uniform float uGain; varying vec2 vUv;",
    "void main() {",
    "  vec3 c = texture2D( tMap, vUv + uTexel * vec2( -2.0, 0.0 ) ).rgb + texture2D( tMap, vUv + uTexel * vec2( 2.0, 0.0 ) ).rgb;",
    "  c += texture2D( tMap, vUv + uTexel * vec2( 0.0, -2.0 ) ).rgb + texture2D( tMap, vUv + uTexel * vec2( 0.0, 2.0 ) ).rgb;",
    "  c += 2.0 * ( texture2D( tMap, vUv + uTexel * vec2( -1.0, 1.0 ) ).rgb + texture2D( tMap, vUv + uTexel * vec2( 1.0, 1.0 ) ).rgb );",
    "  c += 2.0 * ( texture2D( tMap, vUv + uTexel * vec2( -1.0, -1.0 ) ).rgb + texture2D( tMap, vUv + uTexel * vec2( 1.0, -1.0 ) ).rgb );",
    "  gl_FragColor = vec4( c * uGain / 12.0, 1.0 );",
    "}",
  ].join("\n");
  // The last step. The tone mapping is the shoulder of the "neutral" curve of the Khronos group
  // (without its toe, which takes the grey out of dark colours and turned every shadow navy): colours below
  // about 0.8 stay exactly as they are (the palette of the look arrives on the screen unchanged),
  // brighter ones are compressed and go towards white.
  const FINAL_FRAGMENT = [
    "uniform sampler2D tMap; uniform sampler2D tBloom; uniform float uBloom; uniform float uExposure;",
    "varying vec2 vUv;",
    "vec3 neutral( vec3 c ) {",
    "  float peak = max( c.r, max( c.g, c.b ) );",
    "  if ( peak < 0.76 ) return c;",
    "  float d = 0.24, newPeak = 1.0 - d * d / ( peak + d - 0.76 );",
    "  c *= newPeak / peak;",
    "  float g = 1.0 - 1.0 / ( 0.15 * ( peak - newPeak ) + 1.0 );",
    "  return mix( c, vec3( newPeak ), g );",
    "}",
    "vec3 encode( vec3 c ) {   // linear light to the sRGB values of a screen",
    "  return mix( c * 12.92, 1.055 * pow( max( c, vec3( 0.0 ) ), vec3( 1.0 / 2.4 ) ) - 0.055, step( 0.0031308, c ) );",
    "}",
    "void main() {",
    "  vec4 scene = texture2D( tMap, vUv );",
    "  vec3 c = max( scene.rgb, vec3( 0.0 ) ) + uBloom * texture2D( tBloom, vUv ).rgb;",
    "  c = encode( clamp( neutral( c * uExposure ), 0.0, 1.0 ) );",
    "  // a little noise, less than one step of an 8-bit screen, keeps dark gradients free of bands",
    "  c += ( fract( 52.9829189 * fract( dot( gl_FragCoord.xy, vec2( 0.06711056, 0.00583715 ) ) ) ) - 0.5 ) / 255.0;",
    "  // The canvas is laid over the page with this coverage. Light in empty space (the glow) covers",
    "  // as much as it is bright, which on the dark stage is the same as adding it.",
    "  float a = clamp( max( scene.a, max( c.r, max( c.g, c.b ) ) ), 0.0, 1.0 );",
    "  gl_FragColor = vec4( min( c, vec3( a ) ), a );",
    "}",
  ].join("\n");

  class Pipeline {
    constructor(renderer) {
      const gl = renderer.getContext();
      this.renderer = renderer;
      // a wide brightness range needs half-float pictures; without them the glow is merely weaker
      this.type = gl.getExtension("EXT_color_buffer_float") || gl.getExtension("EXT_color_buffer_half_float") ? T.HalfFloatType : T.UnsignedByteType;
      this.samples = Math.min(4, gl.getParameter(gl.MAX_SAMPLES) || 0);
      this.width = 0; this.height = 0; this.rough = false;
      this.targets = [];
      const triangle = new T.BufferGeometry(); // one triangle that covers the whole picture
      triangle.setAttribute("position", new T.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
      this.triangle = triangle;
      this.quad = new T.Mesh(triangle, null);
      this.quad.frustumCulled = false;
      this.scene = new T.Scene();
      this.scene.add(this.quad);
      this.camera = new T.OrthographicCamera(-1, 1, 1, -1, 0, 1);
      // (each pass has a name, which three.js gives to its shader program: a page or a test can then tell which
      // programs a stage holds, see renderer.info.programs)
      const pass = function (name, fragment, uniforms, add) {
        const m = new T.ShaderMaterial({ name: "s3d-" + name, vertexShader: PASS_VERTEX, fragmentShader: fragment, uniforms: uniforms, depthTest: false, depthWrite: false, toneMapped: false });
        if (add) { // new light is added to what is there; the coverage (alpha) stays
          m.blending = T.CustomBlending; m.blendEquation = T.AddEquation; m.blendSrc = T.OneFactor; m.blendDst = T.OneFactor;
          m.blendSrcAlpha = T.ZeroFactor; m.blendDstAlpha = T.OneFactor;
        } else m.blending = T.NoBlending;
        return m;
      };
      this.copy = pass("copy", COPY_FRAGMENT, { tMap: { value: null } });
      this.shade = pass("shade", SHADE_FRAGMENT, { tDepth: { value: null }, uProj: { value: new T.Matrix4() }, uProjInv: { value: new T.Matrix4() }, uRadius: { value: 1 }, uTexel: { value: new T.Vector2() } });
      this.combine = pass("combine", COMBINE_FRAGMENT, { tMap: { value: null }, tShade: { value: null }, uTexel: { value: new T.Vector2() } });
      this.laser = pass("laser", LASER_FRAGMENT, {
        tDepth: { value: null }, uProjInv: { value: new T.Matrix4() }, uCamWorld: { value: new T.Matrix4() },
        uFocus: { value: new T.Vector3() }, uAxis: { value: new T.Vector3(0, 0, -1) }, uColor: { value: new T.Color() },
        uVox: { value: new T.Vector3(1, 1, 1) }, uCore: { value: 0 }, uBeam: { value: 0 }, uWaist: { value: 0.1 },
        uLength: { value: 1 }, uBeyond: { value: 1 }, uFade: { value: 0.45 }, uFalloff: { value: 1.2 },
        uPiece: { value: [new T.Vector4(), new T.Vector4(), new T.Vector4(), new T.Vector4()] }, uPieces: { value: 0 },
      }, true);
      this.bright = pass("bright", BRIGHT_FRAGMENT, { tMap: { value: null }, uTexel: { value: new T.Vector2() }, uThreshold: { value: 1 } });
      this.down = pass("down", DOWN_FRAGMENT, { tMap: { value: null }, uTexel: { value: new T.Vector2() } });
      this.up = pass("up", UP_FRAGMENT, { tMap: { value: null }, uTexel: { value: new T.Vector2() }, uGain: { value: 1 } }, true);
      this.final = pass("final", FINAL_FRAGMENT, { tMap: { value: null }, tBloom: { value: null }, uBloom: { value: 0.5 }, uExposure: { value: 1 } });
    }

    // the off-screen pictures, for a canvas of w x h device pixels (rough: without smooth edges)
    setSize(w, h, rough) {
      if (w === this.width && h === this.height && !!rough === this.rough) return;
      this.release();
      this.width = w; this.height = h; this.rough = !!rough;
      const samples = rough ? 0 : this.samples;
      const make = (tw, th, o) => {
        const t = new T.WebGLRenderTarget(tw, th, Object.assign({ type: this.type, minFilter: T.LinearFilter, magFilter: T.LinearFilter, depthBuffer: false, generateMipmaps: false }, o));
        this.targets.push(t);
        return t;
      };
      this.main = make(w, h, { samples: samples, depthBuffer: true, depthTexture: new T.DepthTexture(w, h) });
      this.lit = make(w, h);
      const hw = Math.max(1, Math.round(w / 2)), hh = Math.max(1, Math.round(h / 2));
      this.crevice = make(hw, hh, { type: T.UnsignedByteType });
      this.mirror = make(hw, hh, { depthBuffer: true, samples: Math.min(2, samples) }); // what the glass reflects (see Stage._reflect)
      this.blur = [];
      let bw = w, bh = h;
      for (let i = 0; i < 6; i++) {
        bw = Math.max(1, Math.round(bw / 2)); bh = Math.max(1, Math.round(bh / 2));
        this.blur.push(make(bw, bh));
        if (Math.min(bw, bh) <= 4) break;
      }
    }
    release() {
      this.targets.forEach(function (t) { if (t.depthTexture) t.depthTexture.dispose(); t.dispose(); });
      this.targets = [];
      this.width = this.height = 0;
    }
    draw(material, target) {
      this.quad.material = material;
      this.renderer.setRenderTarget(target);
      this.renderer.render(this.scene, this.camera);
    }
    // lasers: the Laser objects of the stage; look: { bloom, threshold, exposure }
    render(scene, camera, lasers, look) {
      const r = this.renderer;
      r.setRenderTarget(this.main);
      r.clear();
      r.render(scene, camera);

      if (look.shade > 0) {
        const s = this.shade.uniforms, c = this.combine.uniforms;
        s.tDepth.value = this.main.depthTexture;
        s.uProj.value.copy(camera.projectionMatrix); s.uProjInv.value.copy(camera.projectionMatrixInverse);
        s.uRadius.value = look.shade; s.uTexel.value.set(1 / this.width, 1 / this.height);
        this.draw(this.shade, this.crevice);
        c.tMap.value = this.main.texture; c.tShade.value = this.crevice.texture; c.uTexel.value.set(1.5 / this.width, 1.5 / this.height);
        this.draw(this.combine, this.lit);
      } else {
        this.copy.uniforms.tMap.value = this.main.texture;
        this.draw(this.copy, this.lit);
      }
      const u = this.laser.uniforms;
      u.tDepth.value = this.main.depthTexture;
      u.uProjInv.value.copy(camera.projectionMatrixInverse);
      u.uCamWorld.value.copy(camera.matrixWorld);
      for (let i = 0; i < lasers.length; i++) {
        if (!lasers[i].fill(u)) continue; // switched off
        this.laser.uniformsNeedUpdate = true;
        this.draw(this.laser, this.lit);
      }

      const blur = this.blur, strength = look.bloom;
      if (strength > 0) {
        this.bright.uniforms.tMap.value = this.lit.texture;
        this.bright.uniforms.uTexel.value.set(1 / this.width, 1 / this.height);
        this.bright.uniforms.uThreshold.value = look.threshold;
        this.draw(this.bright, blur[0]);
        for (let i = 1; i < blur.length; i++) {
          this.down.uniforms.tMap.value = blur[i - 1].texture;
          this.down.uniforms.uTexel.value.set(1 / blur[i - 1].width, 1 / blur[i - 1].height);
          this.draw(this.down, blur[i]);
        }
        for (let i = blur.length - 2; i >= 0; i--) {
          this.up.uniforms.tMap.value = blur[i + 1].texture;
          this.up.uniforms.uTexel.value.set(0.5 / blur[i + 1].width, 0.5 / blur[i + 1].height);
          this.draw(this.up, blur[i]);
        }
      }
      this.final.uniforms.tMap.value = this.lit.texture;
      this.final.uniforms.tBloom.value = blur[0].texture;
      this.final.uniforms.uBloom.value = strength > 0 ? strength / blur.length : 0;
      this.final.uniforms.uExposure.value = look.exposure;
      r.setRenderTarget(null);
      r.clear();
      this.draw(this.final, null);
    }
    dispose() {
      this.release();
      this.triangle.dispose();
      [this.copy, this.shade, this.combine, this.laser, this.bright, this.down, this.up, this.final].forEach(function (m) { m.dispose(); });
    }
  }

  // ------------------------------------------------------------------ the page around the canvas
  // The labels, the scale bar and the status line are HTML laid over the canvas: text stays crisp
  // at any zoom and is set in the fonts of the site. The canvas is wrapped in a <div class="s3d">
  // for that. The few rules they need are added to the page once, here, so that assets/style.css
  // does not have to know about the stage.
  // The colours are the tokens of assets/style.css (the overlay is always dark: color-scheme:dark
  // picks the dark value of a light-dark() token); the values after the comma are the fallback
  // for a page without the look.
  const INK = "var(--ink,#eceef8)", MUTE = "var(--mute,#9ba2c4)", SHADE = "var(--stage,#0a0d1b)";
  const ink = function (percent) { return "color-mix(in srgb," + INK + " " + percent + "%,transparent)"; };
  const CSS = [
    // behind the picture: the dark of a studio, a little lighter where the subject stands
    ".s3d{position:relative;display:block;border-radius:12px;background:radial-gradient(ellipse 62% 74% at 50% 46%,#161a29 0,#0c0f1a 48%,#06080f 100%)}",
    ".s3d>canvas{touch-action:pan-y;-webkit-user-select:none;user-select:none;-webkit-tap-highlight-color:transparent}",
    ".s3d>canvas.s3d-turn{cursor:grab}.s3d>canvas.s3d-turning{cursor:grabbing}",
    ".s3d-over{position:absolute;inset:0;overflow:hidden;pointer-events:none;border-radius:inherit;color-scheme:dark;",
    "  font:500 12.5px/1.3 var(--sans,system-ui,sans-serif);color:" + ink(92) + "}",
    ".s3d-over svg{position:absolute;inset:0;width:100%;height:100%;overflow:visible;border-radius:0}",
    ".s3d-over svg path{fill:none;stroke:" + ink(55) + ";stroke-width:1}.s3d-over svg circle{fill:" + ink(94) + "}",
    ".s3d-label{position:absolute;left:0;top:0;white-space:nowrap;text-shadow:0 0 6px " + SHADE + ",0 0 3px " + SHADE + ",0 0 1px " + SHADE + ";will-change:transform}",
    ".s3d-label.mono,.s3d-label b,.s3d-label output{font-family:var(--mono,ui-monospace,Menlo,Consolas,monospace);font-weight:500;font-size:12px}",
    ".s3d-label small{display:block;font-size:11.5px;font-weight:400;color:" + MUTE + "}",
    ".s3d-bar,.s3d-status{position:absolute;bottom:12px;font:500 12.5px/1 var(--mono,ui-monospace,Menlo,Consolas,monospace);color:" + ink(90) + ";",
    "  text-shadow:0 0 6px " + SHADE + ",0 0 2px " + SHADE + "}",
    ".s3d-bar{right:16px;text-align:right}",
    ".s3d-bar i{display:block;margin:7px 0 0 auto;height:9px;border:solid " + ink(82) + ";border-width:0 1.5px;",
    "  background:linear-gradient(" + ink(82) + "," + ink(82) + ") 0 50%/100% 1.5px no-repeat}",
    ".s3d-status{left:16px;display:flex;align-items:center;gap:9px;line-height:1.3;max-width:calc(100% - 190px)}",
    ".s3d-status::before{content:\"\";flex:none;width:8px;height:8px;border-radius:50%;background:var(--dot,var(--accent,#8f97ff));box-shadow:0 0 8px var(--dot,var(--accent,#8f97ff))}",
    ".s3d-status:empty{display:none}",
    // on a narrow canvas (a phone) the status line gets the whole width and the scale bar moves to the top
    ".s3d-narrow .s3d-status{left:12px;bottom:10px;max-width:calc(100% - 24px);font-size:11.5px}",
    ".s3d-narrow .s3d-bar{bottom:auto;top:12px;right:12px;font-size:11.5px}",
    ".s3d-narrow .s3d-label{font-size:12px}",
    ".s3d-notice{position:absolute;inset:0;display:grid;place-items:center;padding:20px;text-align:center;font:400 15px/1.5 var(--sans,system-ui,sans-serif);color-scheme:dark;color:" + MUTE + "}",
  ].join("\n");
  function addStyle() {
    if (document.getElementById("stage3d-style")) return;
    const style = document.createElement("style");
    style.id = "stage3d-style";
    style.textContent = CSS;
    document.head.appendChild(style);
  }
  function el(tag, cls, parent) {
    const node = document.createElement(tag);
    if (cls) node.className = cls;
    if (parent) parent.appendChild(node);
    return node;
  }
  // Wrap the canvas, and return { wrap, over } (the overlay for labels).
  function mount(canvas) {
    addStyle();
    const wrap = el("div", "s3d");
    canvas.parentNode.insertBefore(wrap, canvas);
    wrap.appendChild(canvas);
    // A canvas without a height of its own would take the shape of its drawing buffer, which the
    // stage changes: give it a fixed shape (2:1 unless the height attribute says otherwise).
    let shaped = false;
    if (!canvas.style.height && !canvas.style.aspectRatio) {
      const w = +canvas.getAttribute("width") || 2, h = +canvas.getAttribute("height") || 1;
      canvas.style.aspectRatio = w + " / " + h;
      shaped = true;
    }
    return { wrap: wrap, over: el("div", "s3d-over", wrap), shaped: shaped };
  }
  // ---- for readers who do not see the picture
  // The canvas is an image with a name: role="img" and an aria-label. The label is what the page
  // gave (options.label, stage.describe, or an aria-label already on the canvas), followed by the
  // keys when the stage can be turned. `name` keeps what the canvas had, for dispose().
  const KEYS = "Arrow keys turn it, + and - zoom, 0 resets.";
  function nameCanvas(canvas, text, keys, kept) {
    kept = kept || { role: canvas.getAttribute("role"), label: canvas.getAttribute("aria-label") };
    const said = text || kept.label || "3D picture.";
    canvas.setAttribute("role", "img");
    canvas.setAttribute("aria-label", keys ? said.replace(/\s+$/, "") + (/[.!?]$/.test(said.trim()) ? " " : ". ") + KEYS : said);
    return kept;
  }
  function unnameCanvas(canvas, kept) {
    if (!kept) return;
    if (kept.role === null) canvas.removeAttribute("role"); else canvas.setAttribute("role", kept.role);
    if (kept.label === null) canvas.removeAttribute("aria-label"); else canvas.setAttribute("aria-label", kept.label);
  }
  const GLIDE_MS = 2200;   // how long the camera glides in when a stage appears
  const calm = function () { return window.matchMedia("(prefers-reduced-motion: reduce)").matches; };

  // ---- giving a WebGL context back
  // A browser allows a page about 16 WebGL contexts, and a context lives as long as its canvas,
  // whatever three.js frees. So dispose() loses the context on purpose, and a later
  // Stage3D.create on the same canvas asks for it back first. `given` remembers, per canvas, the
  // extension that can restore it and a promise that the loss has been announced (a context may
  // only be restored after its "webglcontextlost" event was answered with preventDefault).
  const given = new WeakMap();
  function giveBack(canvas, gl) {
    let lose = null;
    try { lose = gl && !gl.isContextLost() && gl.getExtension("WEBGL_lose_context"); } catch (e) { lose = null; }
    if (!lose) return;
    const announced = new Promise(function (resolve) {
      // (the browser notes the answer only after the event has run its course: hence the timeout)
      const heard = function (e) { e.preventDefault(); canvas.removeEventListener("webglcontextlost", heard); setTimeout(resolve, 0); };
      canvas.addEventListener("webglcontextlost", heard);
      setTimeout(resolve, 1000);                 // never wait for ever
    });
    given.set(canvas, { lose: lose, gl: gl, announced: announced });
    lose.loseContext();
  }
  // Resolves to true when the canvas can carry a new stage (after its context came back, if it
  // had been given back), to false when the context did not return.
  function takeBack(canvas) {
    const was = given.get(canvas);
    if (!was) return Promise.resolve(true);
    given.delete(canvas);
    return was.announced.then(function () {
      if (!was.gl.isContextLost()) return true;
      return new Promise(function (resolve) {
        const done = function (ok) { canvas.removeEventListener("webglcontextrestored", back); clearTimeout(timer); resolve(ok); };
        const back = function () { done(true); };
        const timer = setTimeout(function () { done(!was.gl.isContextLost()); }, 3000);
        canvas.addEventListener("webglcontextrestored", back);
        try { was.lose.restoreContext(); } catch (e) { done(false); }
      });
    });
  }
  function unmount(canvas, wrap) {
    if (!wrap.parentNode) return;
    wrap.parentNode.insertBefore(canvas, wrap);
    wrap.remove();
  }

  // A round length for the scale bar: 1, 2 or 5 times a power of ten, and its text. A length below
  // one unit is written in the next smaller metric unit (0.2 um becomes 200 nm).
  const METRIC = ["pm", "nm", "µm", "mm", "m", "km"];
  function roundLength(max) {
    const power = Math.pow(10, Math.floor(Math.log10(max)));
    const m = max / power;
    return (m >= 5 ? 5 : m >= 2 ? 2 : 1) * power;
  }
  function lengthText(value, units) {
    let i = METRIC.indexOf(units === "um" ? "µm" : units);
    if (i < 0) return +value.toPrecision(3) + " " + units;
    while (value < 0.9999 && i > 0) { value *= 1000; i--; }
    while (value >= 999.9 && i < METRIC.length - 1 && METRIC[i] !== "m") { value /= 1000; i++; }
    return +value.toPrecision(3) + " " + METRIC[i];
  }

  // ------------------------------------------------------------------ the stage
  class Stage {
    constructor(canvas, o) {
      readTokens();
      this.canvas = canvas;
      this.webgl = true;
      this.THREE = T;
      this.options = o;
      this.units = pick(o.units, "µm");
      this.unitScale = pick(o.unitScale, 1); // how many `units` one length unit of the scene is
      const dom = mount(canvas);
      this.wrap = dom.wrap; this.over = dom.over; this._shaped = dom.shaped;
      this._labels = []; this._lasers = []; this._kit = []; this._layers = []; this._frame = []; this._drawn = [];
      this._materials = new Map();

      // ---- the renderer. The scene is drawn off-screen (see Pipeline), so the canvas itself
      // needs neither a depth buffer nor anti-aliasing.
      // The context is asked for here: three.js would write an error to the console if it got none.
      const wanted = { alpha: true, premultipliedAlpha: true, antialias: false, depth: false, stencil: false, powerPreference: "high-performance" };
      const gl = canvas.getContext("webgl2", wanted);
      if (!gl || gl.isContextLost()) throw new Error("the canvas gave no WebGL2 context");
      const renderer = this.renderer = new T.WebGLRenderer(Object.assign({ canvas: canvas, context: gl }, wanted));
      renderer.setClearColor(0x000000, 0);
      renderer.autoClear = false;
      renderer.toneMapping = T.NoToneMapping; // done by the last pass of the pipeline
      renderer.shadowMap.enabled = o.shadows !== false;
      renderer.shadowMap.type = T.PCFShadowMap;
      renderer.shadowMap.autoUpdate = false;   // only when the content changed, not when the camera turned
      this.pipeline = new Pipeline(renderer);
      // Only what shines by itself glows: the focus and a line just exposed are 12 to 14 times
      // brighter than white, the reflection of a lamp on gold a few times.
      this.look = { bloom: pick(o.bloom, 0.8), threshold: pick(o.bloomThreshold, 4), exposure: pick(o.exposure, 1), shade: 0 };
      this._rough = false;                              // two pictures in a row took more than a second each: no smooth edges for this scene (see _render)
      this._level = 0; this._slow = 0;                  // the quality steps down when the frames come too slowly (see _pace)

      // ---- the scene and its light
      const scene = this.scene = new T.Scene();
      this._studio = studio(renderer);
      scene.environment = this._studio.texture;
      scene.environmentIntensity = 0.6 * pick(o.ambient, 1);

      // ---- what is in view: the region to fit and the point to look at
      this._region(pick(o.size, 10), true);
      const orbit = o.orbit === undefined || o.orbit === true ? {} : o.orbit;
      this.orbit = orbit ? Object.assign({ minElevation: -8, maxElevation: 89, minZoom: 0.5, maxZoom: 8, wheel: "active" }, orbit) : null;
      this.home = { azimuth: pick(o.azimuth, 30), elevation: pick(o.elevation, 22), zoom: pick(o.zoom, 1), target: v3(o.target || [0, 0, 0]).clone() };
      this.view = { azimuth: this.home.azimuth, elevation: this.home.elevation, zoom: this.home.zoom, target: this.home.target.clone() };
      this.goal = { azimuth: this.home.azimuth, elevation: this.home.elevation, zoom: this.home.zoom, target: this.home.target.clone() };
      this.autoRotate = o.autoRotate === true ? 6 : +o.autoRotate || 0; // degrees per second
      this.fov = pick(o.fov, 24);
      this.camera = o.projection === "orthographic" ? new T.OrthographicCamera(-1, 1, 1, -1, 0.01, 100) : new T.PerspectiveCamera(this.fov, 2, 0.1, 100);
      this.camera.up.set(0, 0, 1);

      // The key light: a lamp far away, above and to the left of the first view, fixed to the
      // scene (turn the scene and you see its shaded side). It throws the soft shadows.
      const lo = o.light || {};
      const key = this.key = new T.DirectionalLight(new T.Color().setRGB(1.0, 0.96, 0.9), pick(lo.intensity, 2.7));
      key.castShadow = true;
      const map = Math.min(2048, renderer.capabilities.maxTextureSize);
      key.shadow.mapSize.set(map, map);
      key.shadow.bias = -0.0006;
      key.shadow.radius = 3.5;                           // the softness of the edge, in texels
      key.shadow.intensity = pick(lo.shadow, 0.82);
      this._lamp();
      scene.add(key, key.target);
      // The rim light stands behind the scene, seen from the camera, and walks around with it: it
      // draws a crisp cool edge on whatever is in view (see _lights). It throws no shadow.
      const rim = this.rimLight = new T.DirectionalLight(new T.Color().setRGB(0.66, 0.78, 1.0), pick(lo.rim, 2.6));
      // The light of the laser spot on what stands around it. In reality the resist scatters very
      // little; like the brightness of the cone it is not to scale. (Both lamps hang on the target
      // of the key, so that they stay when the stage is emptied.)
      const spot = this.spotLight = new T.PointLight(new T.Color(1, 1, 1), 0);
      key.target.add(rim, rim.target, spot);

      // the first view is reached by a short glide of the camera (see _aim)
      this._glide = o.intro === false || calm() ? 0 : 1; this._glideFrom = null;

      // ---- the overlay: scale bar and status line
      this._svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
      this._svg.setAttribute("aria-hidden", "true");
      this.over.appendChild(this._svg);
      this._status = el("div", "s3d-status", this.over);
      this._bar = null;
      if (o.scaleBar !== false) {
        this._bar = el("div", "s3d-bar", this.over);
        this._bar.style.visibility = "hidden";   // until the first picture says how long it is
        this._barText = el("span", "", this._bar);
        this._barLine = el("i", "", this._bar);
      }

      // ---- time, play and pause
      const still = calm();
      this.playing = !still && !o.paused;
      this.time = still ? pick(o.still, 0) : 0; // under reduced motion the picture shows this moment
      const place = canvas.getBoundingClientRect();
      this._inView = place.bottom > -120 && place.top < window.innerHeight + 120;
      this._raf = 0; this._last = null;
      // _dirty: the content changed (run the callbacks, draw, renew the shadows);
      // _redraw: only the view or the size changed (draw)
      this._dirty = true; this._redraw = true; this._content = true; this._inFrame = false;
      this._moving = false; this._touched = -1e9; this._shadowed = -1e9; this._late = 0;
      this._shown = false;                     // has a first picture been drawn?
      this._disposed = false;
      const box = canvas.closest(".animation") || document;
      this._button = box.querySelector("[data-play]");
      this._onButton = () => { if (this.playing) this.pause(); else this.play(); };
      if (this._button) this._button.addEventListener("click", this._onButton);
      this._label();

      this._watch();
      if (this.orbit) this._hands();
      this._said = o.label || "";
      this._name = nameCanvas(canvas, this._said, !!this.orbit);
      // the fonts of the site may arrive after the first picture: the labels are measured again
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => { if (this._disposed) return; this._labels.forEach(function (l) { l.w = 0; }); this._look(); });
      this._request();
    }

    // Where the key light stands and how wide its shadows reach: from the first view (home) and
    // the options light and shadowSize.
    _lamp() {
      const o = this.options, lo = o.light || {}, key = this.key;
      const la = pick(lo.azimuth, this.home.azimuth - 72) * RAD, le = pick(lo.elevation, 50) * RAD;
      const reach = pick(o.shadowSize, this.radius * 2.6) / 2; // half the width of the region that gets shadows
      key.position.copy(this.home.target).add(new T.Vector3(Math.sin(la) * Math.cos(le), -Math.cos(la) * Math.cos(le), Math.sin(le)).multiplyScalar(reach * 4));
      key.target.position.copy(this.home.target);
      Object.assign(key.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: reach * 0.5, far: reach * 8 });
      key.shadow.camera.updateProjectionMatrix();
      key.shadow.normalBias = (2 * reach / key.shadow.mapSize.x) * 3;  // a few texels of the shadow map
    }
    // Empty the stage for another scene of the same kind, and keep what is costly to make: the
    // WebGL context, the studio light, the off-screen pictures and the compiled shaders. Everything
    // the kit made, every label and every onFrame and onDraw callback is taken out. options: size,
    // target, azimuth, elevation, zoom, orbit (its limits), shadowSize, light, paused, still, label,
    // as for Stage3D.create; what is left out stays as it is. The geometry that was taken out is
    // freed after the next picture. Its materials are kept until the reset after this one: a
    // shader lives as long as a material uses it, so the materials of the new scene, also those
    // that are first drawn much later (a hidden laser), find their shaders compiled.
    reset(o) {
      o = o || {};
      this._rough = false;
      this._fill = undefined;
      Object.assign(this.options, o);
      this._labels.forEach(function (l) { l.node.remove(); });
      const old = this.scene.children.filter((c) => c !== this.key && c !== this.key.target);
      old.forEach((c) => { this.scene.remove(c); });
      if (old.length) {
        const shared = Array.from(this._materials.values()), mine = [];
        old.forEach(function (object) { object.traverse(function (node) {
          (Array.isArray(node.material) ? node.material : node.material ? [node.material] : []).concat(node.customDepthMaterial ? [node.customDepthMaterial] : [])
            .forEach(function (m) { if (shared.indexOf(m) < 0 && mine.indexOf(m) < 0) mine.push(m); });
        }); });
        this._trash = (this._trash || []).concat(old);
        this._stale = (this._stale || []).concat(this._kept || []);   // the materials of the scene before the last one
        this._kept = mine;
      }
      this._labels = []; this._lasers = []; this._kit = []; this._layers = []; this._frame = []; this._drawn = [];
      this.status("");
      if (o.size !== undefined) this._region(o.size, true);
      if (this.orbit && o.orbit && o.orbit !== true) Object.assign(this.orbit, { minElevation: -8, maxElevation: 89 }, o.orbit);
      else if (this.orbit && o.orbit === true) Object.assign(this.orbit, { minElevation: -8, maxElevation: 89 });
      const h = this.home;
      if (o.azimuth !== undefined) h.azimuth = o.azimuth;
      if (o.elevation !== undefined) h.elevation = o.elevation;
      if (o.zoom !== undefined) h.zoom = o.zoom;
      if (o.target) h.target.copy(v3(o.target));
      [this.view, this.goal].forEach(function (v) { v.azimuth = h.azimuth; v.elevation = h.elevation; v.zoom = h.zoom; v.target.copy(h.target); });
      this._lamp();
      const still = calm();
      if (o.paused !== undefined || still) this.playing = !still && !o.paused;
      this.time = still ? pick(this.options.still, 0) : 0;
      this._last = null; this._touched = -1e9; this._shadowed = -1e9;
      this._label();
      if (o.label !== undefined) this.describe(o.label);
      return this.invalidate();
    }
    // What the picture shows, in a sentence, for readers who do not see it (the aria-label of
    // the canvas). The keys that turn the stage are added by themselves.
    describe(text) {
      this._said = text || "";
      nameCanvas(this.canvas, this._said, !!this.orbit, this._name);
      return this;
    }

    // ================================================================ time and frames
    // fn(t, dt): t in seconds, advancing only while playing; dt the step since the last frame.
    // It is also called once after stage.invalidate(), with dt = 0, so one function can serve
    // the animation and the sliders. Return false from it when nothing changed in this frame:
    // if no callback changed anything, no picture is drawn.
    onFrame(fn) { this._frame.push(fn); this.invalidate(); return this; }
    // Ask for one more frame: after a slider moved, or after you changed an object of three.js
    // yourself. Everything of the kit calls it for you.
    invalidate() {
      this._content = true;
      if (this._inFrame) this._again = true; // asked from inside a callback: it is this very frame
      else { this._dirty = true; this._request(); }
      return this;
    }
    // Take back the requests for a picture that was not drawn yet (invalidate(), or an object of the
    // kit that was changed): for a page that knows the next picture is not worth its cost yet,
    // because more is about to change. What was changed is in the next picture that is drawn. A view
    // that moves, a new size and a film that plays are drawn all the same. A label that is shown,
    // hidden or moved asks for a redraw of its own kind: to take that back too, read asked() before
    // the changes and hand it to rest(): a redraw that was wanted before that moment stays.
    asked() { return !!this._redraw; }
    rest(askedBefore) { this._dirty = false; this._again = false; if (askedBefore === false) this._redraw = false; return this; }
    // fn() runs after every picture that was drawn, also when only the view changed (a drag, a
    // new size): the place to move overlays of your own with stage.project().
    onDraw(fn) { this._drawn.push(fn); this._look(); return this; }
    play() { this.playing = true; this._label(); this._last = null; this._request(); return this; }
    pause() { this.playing = false; this._label(); return this; }
    setTime(t) { this.time = Math.max(0, t); return this.invalidate(); }
    _label() {
      if (!this._button) return;
      this._button.textContent = this.playing ? "Pause" : "Play";
      this._button.dataset.state = this.playing ? "playing" : "paused";
    }
    // The view or the overlay changed (not the content): draw, without renewing the shadows.
    _look() {
      if (this._inFrame) this._again = true; // asked from inside a callback: it is this very frame
      else { this._redraw = true; this._request(); }
    }
    _request() {
      // out of view nothing is drawn, except the very first picture (like Anim.loop: a page that
      // is printed, or captured as a whole, shows every stage)
      if (this._raf || this._disposed || (!this._inView && this._shown)) return;
      this._raf = requestAnimationFrame((now) => this._tick(now));
    }
    _tick(now) {
      this._raf = 0;
      if (this._disposed) return;
      if (!this._inView && this._shown) { this._last = null; return; } // scrolled away since this frame was asked for
      // A long gap (the tab was in the background) counts as a tenth of a second, not as a jump.
      const dt = this._last === null ? 0 : Math.min(0.1, (now - this._last) / 1000);
      if (this._last !== null) this._pace(now - this._last);
      this._last = now;
      const step = this.playing ? dt : 0;
      this.time += step;
      const content = this._dirty;
      let changed = content || this._redraw;
      this._dirty = this._redraw = false;
      if (this.playing || content) {
        this._inFrame = true; this._again = false;
        for (let i = 0; i < this._frame.length; i++) if (this._frame[i](this.time, step) !== false) changed = true;
        this._inFrame = false;
        if (this._again) changed = true;
      }
      if (this._eye(dt)) changed = true;
      if (this._glide > 0 && this._inView) {     // the camera glides in, by the clock: a slow computer gets there in the same time
        if (this._glideFrom === null) this._glideFrom = now;
        this._glide = Math.max(0, 1 - (now - this._glideFrom) / GLIDE_MS);
        changed = true;
      }
      if (changed) this._render();
      // Go on while something moves; otherwise rest until someone asks (invalidate, a drag, Play).
      if ((this.playing && (this._frame.length || this.autoRotate)) || this._moving || this._glide > 0 || this._dirty || this._redraw) this._request();
      else this._last = null;
      if (!this._inView) this._last = null;
    }
    // When a dozen pictures in a row took longer than 45 ms each, the computer cannot keep up: the
    // picture gets simpler, one step at a time. Step 1: fewer pixels, no shade in crevices. Step 2:
    // fewer pixels still, no reflection in the glass. options.quality: "high" switches this off.
    // A picture that took more than a quarter of a second counts for as many as its time holds
    // quarters, so that a scene which takes seconds to draw steps down after one or two pictures
    // and not after a dozen. (A gap because the page was hidden is no slow picture: see _watch.)
    // A step alone asks for no picture: it holds from the next one that is drawn anyway. (A scene at rest
    // was drawn already, better than it would be now, and for the scenes that need the step a second
    // picture costs seconds.)
    _pace(ms) {
      if (this._level >= 2 || this._high() || !this._shown) return;
      this._slow = ms > 45 ? this._slow + (ms > 250 ? Math.min(12, Math.ceil(ms / 250)) : 1) : Math.max(0, this._slow - 2);
      if (this._slow < 12) return;
      this._level++; this._slow = 0;
    }
    _high() { return pick(this.options.quality, window.Stage3D.quality) === "high"; }
    // Without a graphics card the smooth edges (four samples for each pixel) are more than half of what a scene
    // of a hundred thousand tubes costs. Where two pictures in a row took more than a second each they are left
    // out, until the scene is replaced (reset). One slow picture alone may be a shader that was made for it.
    _weigh() { if (!this._rough && Math.min(this.drawMs || 0, this.drawMsBefore || 0) > 1000) this.smooth(false); }
    // smooth(false): for a page that knows that the next picture will take seconds. It holds until smooth(true) or
    // reset(). It asks for no picture of its own, and with quality "high" it does nothing.
    smooth(on) { this._rough = on === false && !this._high(); return this; }
    // Rest while scrolled out of view; follow the size of the element.
    _watch() {
      if ("IntersectionObserver" in window) {
        this._io = new IntersectionObserver((entries) => {
          this._inView = entries[entries.length - 1].isIntersecting;
          if (this._inView) { this._last = null; this._redraw = true; this._request(); }
        }, { rootMargin: "120px" });
        this._io.observe(this.canvas);
      }
      if ("ResizeObserver" in window) {
        this._ro = new ResizeObserver(() => { this._redraw = true; this._request(); });
        this._ro.observe(this.canvas);
      }
      this._onLost = (e) => { e.preventDefault(); };
      this._onRestored = () => {
        // Everything on the graphics card is gone. three.js sends geometry and pictures again by
        // itself when they are next used; only the studio, which was drawn once, is drawn anew.
        // (The old one is not disposed: its memory went with the old context.)
        this._studio = studio(this.renderer);
        this.scene.environment = this._studio.texture;
        this.invalidate();
      };
      this.canvas.addEventListener("webglcontextlost", this._onLost);
      this.canvas.addEventListener("webglcontextrestored", this._onRestored);
      // a page in the background gets no frames: the gap until it is seen again is not the time of a picture
      this._onHidden = () => { this._last = null; this._away = performance.now(); };
      document.addEventListener("visibilitychange", this._onHidden);
    }

    // ================================================================ the camera
    // Change the view: any of { azimuth, elevation, zoom, target, size }. Angles in degrees.
    // azimuth 0 looks along +y (x to the right), larger values walk around the scene
    // anticlockwise seen from above; elevation is the height of the eye above the horizon.
    // It glides there; pass true as the second argument to jump. When the visitor asked the system
    // for reduced motion it always jumps.
    setView(view, jump) {
      const g = this.goal;
      if (view.size !== undefined || view.zoom !== undefined && view !== this.home) this._fill = 1;   // the page frames the picture itself
      jump = jump || calm();
      if (view.azimuth !== undefined) g.azimuth = view.azimuth;
      if (view.elevation !== undefined) g.elevation = view.elevation;
      if (view.zoom !== undefined) g.zoom = view.zoom;
      if (view.target) g.target.copy(v3(view.target));
      if (view.size !== undefined) this._region(view.size, jump);
      if (jump) { const v = this.view; v.azimuth = g.azimuth; v.elevation = g.elevation; v.zoom = g.zoom; v.target.copy(g.target); Object.assign(this.region, this.goalRegion); }
      this._look();
      return this;
    }
    resetView() { return this.setView(this.home); }
    // Come nearer (a factor above 1) or step back (below 1), within the limits of the orbit: for
    // the + and - buttons of a page. It glides there, like every change of the view.
    zoomBy(factor) {
      const o = this.orbit || { minZoom: 0.5, maxZoom: 8 };
      this.goal.zoom = clamp(this.goal.zoom * (+factor > 0 ? +factor : 1), o.minZoom, o.maxZoom);
      this._touched = performance.now();
      this._look();
      return this;
    }
    // The region that must fit in the picture, around the point the camera looks at:
    //   a number      a ball of this diameter
    //   [d, h]        an upright cylinder: diameter d, height h (a disc with what stands on it)
    //   [x, y, z]     a box
    // The camera turns around the z axis, so a box is fitted as the cylinder around it.
    _region(size, jump) {
      let g;
      if (!Array.isArray(size)) g = { ball: true, r: size / 2, h: size / 2 };
      else if (size.length === 2) g = { ball: false, r: size[0] / 2, h: size[1] / 2 };
      else g = { ball: false, r: 0.5 * Math.hypot(size[0], size[1]), h: (size[2] || 0) / 2 };
      this.goalRegion = g;                       // the view glides there (see _eye)
      if (jump || !this.region) this.region = Object.assign({}, g);
      this.region.ball = g.ball;
      // the radius of the ball around the region: a measure for "the size of the scene"
      this.radius = g.ball ? g.r : Math.hypot(g.r, g.h);
    }
    // How far the eye must be for the region to fit, seen from the elevation el (radians), with
    // tanV and tanH the tangents of half the opening angle of the camera, up and across. For
    // every point of the two rims of the cylinder: it is seen inside the picture when
    // |y| <= (distance - z) tanV, with y up in the picture and z towards the eye.
    _fit(el, tanV, tanH) {
      const g = this.region, margin = 1.02;
      if (g.ball) return g.r * margin / Math.sin(Math.atan(Math.min(tanV, tanH)));
      const sin = Math.sin(el), cos = Math.cos(el);
      let d = 0;
      for (let i = 0; i < 24; i++) {
        const phi = (i / 24) * 2 * Math.PI, x = g.r * Math.cos(phi), y = g.r * Math.sin(phi);
        for (let side = -1; side <= 1; side += 2) {
          const z = side * g.h;
          const up = y * sin + z * cos, toEye = -y * cos + z * sin;
          d = Math.max(d, Math.abs(up) * margin / tanV + toEye, Math.abs(x) * margin / tanH + toEye);
        }
      }
      return d;
    }
    // A page usually gives the size of the glass, and the structure on it is much smaller. Glass with
    // a soft edge has nothing to show out there, so the camera comes nearer until what is written
    // fills the picture: at most a third nearer, and only when the page gave no zoom of its own
    // (options.fill: false switches it off). It is worked out once, with the first picture, from all
    // that will be written, so that the scale never changes while things grow.
    _filled(el, aspect) {
      const o = this.options;
      if (o.fill === false || o.zoom !== undefined || !this.camera.isPerspectiveCamera || !this._kit.some(function (s) { return s.soft; })) return 1;
      const at = this.home.target, box = new T.Box3(), p = new T.Vector3();
      this._kit.forEach(function (q) {
        if (q instanceof Lines) for (let i = 0; i < 3 * q.count; i += 3) { box.expandByPoint(p.fromArray(q.a, i)); box.expandByPoint(p.fromArray(q.b, i)); }
        else if (q instanceof Spheres || q instanceof Isosurface) box.expandByObject(q.object);
      });
      this.scene.children.forEach(function (c) { if (c.isMesh && c.castShadow && c.frustumCulled) box.expandByObject(c); });
      if (box.isEmpty()) return 1;
      const r = Math.max(Math.hypot(box.max.x - at.x, box.max.y - at.y), Math.hypot(box.min.x - at.x, box.min.y - at.y), Math.hypot(box.min.x - at.x, box.max.y - at.y), Math.hypot(box.max.x - at.x, box.min.y - at.y));
      const h = Math.max(box.max.z - at.z, at.z - box.min.z), tanV = Math.tan((this.fov / 2) * RAD);
      const all = this.region, wide = this._fit(el, tanV, tanV * aspect);
      this.region = { ball: false, r: Math.max(r, 1e-6), h: Math.max(h, 1e-6) };
      const near = this._fit(el, tanV, tanV * aspect);
      this.region = all;
      return clamp(wide / near, 1, 1.33);
    }
    // Ease the view towards its goal and add the slow turn. True while it is still moving.
    _eye(dt) {
      const v = this.view, g = this.goal;
      if (this.autoRotate && this.playing && !this._drag && performance.now() - this._touched > 2500) {
        g.azimuth += this.autoRotate * dt; v.azimuth += this.autoRotate * dt;
      }
      const k = 1 - Math.exp(-dt * 14);
      const now = this.region, to = this.goalRegion;
      const far = Math.abs(g.azimuth - v.azimuth) + Math.abs(g.elevation - v.elevation) + Math.abs(Math.log(g.zoom / v.zoom)) * 40 + v.target.distanceTo(g.target) / this.radius * 40
        + (Math.abs(to.r - now.r) + Math.abs(to.h - now.h)) / this.radius * 40;
      const snap = far < 0.02 || (dt > 0 && calm());   // reduced motion: no gliding, also after a key or a drag
      if (snap || dt === 0) {
        const jumped = far > 0;
        if (snap) { v.azimuth = g.azimuth; v.elevation = g.elevation; v.zoom = g.zoom; v.target.copy(g.target); now.r = to.r; now.h = to.h; }
        this._moving = !snap;
        return jumped || (this.autoRotate && this.playing);
      }
      v.azimuth += (g.azimuth - v.azimuth) * k;
      v.elevation += (g.elevation - v.elevation) * k;
      v.zoom *= Math.pow(g.zoom / v.zoom, k);
      v.target.lerp(g.target, k);
      now.r += (to.r - now.r) * k; now.h += (to.h - now.h) * k;
      this._moving = true;
      return true;
    }
    // Put the camera where the view says, for a canvas of w x h CSS pixels.
    _aim(w, h) {
      const v = this.view, cam = this.camera, aspect = w / h;
      // the glide at the start: from a little farther away and a little to the side. It is laid over
      // the view (stage.view is the view the page asked for, from the first moment on).
      const g = this._inView ? Math.pow(this._glide, 3) : 0, low = Math.min(12, Math.abs(v.elevation) * 0.5) * (v.elevation < 0 ? -1 : 1);
      const az = (v.azimuth - 26 * g) * RAD, el = (v.elevation - low * g) * RAD, zoom = v.zoom * (this._fill || 1) / (1 + 0.45 * g);
      this._seen = az;
      if (this._fill === undefined) this._fill = this._filled(el, aspect);
      const dir = new T.Vector3(Math.sin(az) * Math.cos(el), -Math.cos(az) * Math.cos(el), Math.sin(el));
      if (cam.isPerspectiveCamera) {
        // as near as the region allows: it fills the picture from whatever height it is seen
        const tanV = Math.tan((this.fov / 2) * RAD);
        const d = this._fit(el, tanV, tanV * aspect) / zoom;
        cam.fov = this.fov; cam.aspect = aspect;
        cam.near = d * 0.02; cam.far = d + this.radius * 12;
        cam.position.copy(v.target).addScaledVector(dir, d);
        this.pxPerUnit = (h / 2) / (d * tanV);
      } else {
        // without perspective the distance does not matter: the same fit with a far, narrow camera
        const far = 1e4 * this.radius, halfH = this._fit(el, 1 / far, aspect / far) / far / zoom;
        cam.left = -halfH * aspect; cam.right = halfH * aspect; cam.top = halfH; cam.bottom = -halfH;
        cam.near = 0.01; cam.far = this.radius * 24;
        cam.position.copy(v.target).addScaledVector(dir, this.radius * 12);
        this.pxPerUnit = (h / 2) / halfH;
      }
      cam.up.set(0, 0, 1);
      cam.lookAt(v.target);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
    }
    // The lamps that depend on the view: the studio and the rim light walk around with the camera, so
    // that the scene is well lit from every side; the lamp of the laser spot sits in the focus.
    _lights() {
      const cam = this.camera, to = this._to = this._to || new T.Vector3(), side = this._side = this._side || new T.Vector3();
      // (a structure that hangs from the glass is lit from below: a page asks for that with light.elevation below 0)
      const under = this.key.position.z < this.key.target.position.z;
      this.scene.environmentRotation.set(under ? Math.PI : 0, 0, this._seen - 30 * RAD);
      to.copy(cam.position).sub(this.view.target).normalize();
      side.setFromMatrixColumn(cam.matrixWorld, 0);
      this.rimLight.position.copy(to).multiplyScalar(-0.75).addScaledVector(side, 0.75).add(new T.Vector3(0, 0, under ? -0.55 : 0.55)).multiplyScalar(this.radius * 4);
      let best = null, power = 0;
      this._lasers.forEach(function (l) { const p = l.visible ? l.power * l.power * l.brightness : 0; if (p > power) { power = p; best = l; } });
      const spot = this.spotLight;
      spot.intensity = 0;
      if (best) {
        const reach = best.voxel[1] * 0.8;
        spot.position.copy(best.focus).sub(this.key.target.position);
        spot.color.copy(best.color);
        spot.intensity = 9 * power * reach * reach;
      }
    }
    // What the glass mirrors. Dry glass reflects about a twentieth of the light that falls straight
    // on it and much more at a glancing angle. Under liquid resist it reflects next to nothing,
    // because both have nearly the same refractive index: so the mirror image appears when the
    // developer has washed the resist away, and nothing has to be drawn before. The scene is drawn a
    // second time, at half the size, seen from the mirrored place of the eye.
    _reflect() {
      const cam = this.camera, kit = this._kit;
      let floor = null;
      kit.forEach((s) => {
        if (!(s instanceof Substrate) || !s.marks) return;
        const m = s.marks;
        m.uMirror.value = 0;
        if (this._level >= 2 || !s.object.visible || !s.mirror || (cam.position.z - s.z) * s.down <= 0) return;
        let wet = 0;
        kit.forEach(function (q) {
          if (!(q instanceof Resist) || !q.object.visible || q.down !== s.down || Math.abs(q.at - s.z) > 1e-3 * s.thickness) return;
          if (Math.hypot(q.object.position.x - s.object.position.x, q.object.position.y - s.object.position.y) > s.reach) return;
          const h = q.level / q.height;
          wet = Math.max(wet, Math.min(1, h / 0.12) * Math.min(1, q.opacity * 2));
        });
        if (wet > 0.98 || (floor && Math.abs(floor.z - s.z) > 1e-6)) return;
        m.uMirror.value = s.mirror * (1 - wet);
        floor = floor || s;
      });
      if (!floor) return;
      const eye = this._mirrorEye = this._mirrorEye || new T.PerspectiveCamera(), z0 = floor.z, down = floor.down, t = this.view.target;
      eye.position.set(cam.position.x, cam.position.y, 2 * z0 - cam.position.z);
      eye.up.set(0, 0, 1);
      eye.lookAt(t.x, t.y, 2 * z0 - t.z);
      eye.updateMatrixWorld();
      eye.projectionMatrix.copy(cam.projectionMatrix);
      const vp = this._mirrorVP = this._mirrorVP || new T.Matrix4();
      // nothing below the glass may be seen in it: the near plane of this camera is laid into the
      // surface (E. Lengyel's oblique near plane)
      if (cam.isPerspectiveCamera) {
        const plane = new T.Plane(new T.Vector3(0, 0, down), -down * z0).applyMatrix4(eye.matrixWorldInverse);
        const e = eye.projectionMatrix.elements, q = new T.Vector4();
        q.x = (Math.sign(plane.normal.x) + e[8]) / e[0]; q.y = (Math.sign(plane.normal.y) + e[9]) / e[5]; q.z = -1; q.w = (1 + e[10]) / e[14];
        const c = new T.Vector4(plane.normal.x, plane.normal.y, plane.normal.z, plane.constant);
        c.multiplyScalar(2 / c.dot(q));
        e[2] = c.x; e[6] = c.y; e[10] = c.z + 1; e[14] = c.w;
      }
      eye.projectionMatrixInverse.copy(eye.projectionMatrix).invert();
      vp.multiplyMatrices(eye.projectionMatrix, eye.matrixWorldInverse);
      const away = [];
      const hide = function (o) { if (o.visible) { o.visible = false; away.push(o); } };
      this._layers.forEach(function (l) { l.objects.forEach(hide); });
      kit.forEach(function (s) { if (s instanceof Substrate) hide(s.object); });
      // (an object of the scene whose userData.noMirror is true is left out of the mirror image: a wire frame, a very large batch)
      this.scene.children.forEach(function (o) { if (o.userData.noMirror) hide(o); });
      const r = this.renderer, picture = this.pipeline.mirror;
      r.setRenderTarget(picture); r.clear(); r.render(this.scene, eye);
      away.forEach(function (o) { o.visible = true; });
      kit.forEach(function (s) {
        if (!(s instanceof Substrate) || !s.marks) return;
        s.marks.tMirror.value = picture.texture; s.marks.uMirrorVP.value.copy(vp);
        s.marks.uMirrorTexel.value.set(1 / picture.width, 1 / picture.height);
      });
    }
    // Drag to turn, wheel or pinch to zoom, double-click to reset, arrow keys for the keyboard.
    // On a touch screen a vertical drag still scrolls the page (touch-action: pan-y), and the
    // wheel scrolls the page too until the visitor has taken hold of the stage once.
    _hands() {
      const c = this.canvas, o = this.orbit, g = this.goal;
      const pointers = new Map();
      let pinch = 0, active = false, held = null, moved = 0;
      c.classList.add("s3d-turn");
      if (!c.hasAttribute("tabindex")) { c.tabIndex = 0; this._tabbed = true; }
      const touch = () => { this._touched = performance.now(); this._redraw = true; this._request(); };
      const limit = () => {
        g.elevation = clamp(g.elevation, o.minElevation, o.maxElevation);
        g.zoom = clamp(g.zoom, o.minZoom, o.maxZoom);
      };
      const on = (type, fn, options) => { c.addEventListener(type, fn, options); this._off.push(() => c.removeEventListener(type, fn, options)); };
      this._off = [];
      on("pointerdown", (e) => {
        if (e.pointerType === "mouse" && e.button !== 0) return;
        pointers.set(e.pointerId, [e.clientX, e.clientY]);
        try { c.setPointerCapture(e.pointerId); } catch (err) { /* the pointer is gone already */ }
        if (pointers.size === 1) { held = { azimuth: g.azimuth, elevation: g.elevation, zoom: g.zoom }; moved = 0; }
        active = true; this._drag = true; pinch = 0;
        c.classList.add("s3d-turning");
        touch();
      });
      on("pointermove", (e) => {
        const was = pointers.get(e.pointerId);
        if (!was) return;
        pointers.set(e.pointerId, [e.clientX, e.clientY]);
        if (pointers.size === 1) {
          // A finger first has to travel a little: if it is on its way down the page, the browser
          // takes the gesture over within these few pixels (and says so with pointercancel).
          moved += Math.abs(e.clientX - was[0]) + Math.abs(e.clientY - was[1]);
          if (e.pointerType !== "touch" || moved > 12) {
            g.azimuth -= (e.clientX - was[0]) * 0.4;
            g.elevation += (e.clientY - was[1]) * 0.4;
          }
        } else if (pointers.size === 2) {
          const p = Array.from(pointers.values()), d = Math.hypot(p[0][0] - p[1][0], p[0][1] - p[1][1]);
          if (pinch > 0 && d > 0) g.zoom *= d / pinch;
          pinch = d;
        }
        limit(); touch();
      });
      const release = (e) => {
        pointers.delete(e.pointerId);
        pinch = 0;
        if (!pointers.size) { this._drag = false; c.classList.remove("s3d-turning"); }
      };
      on("pointerup", release);
      // the browser took the gesture over to scroll the page: the scene stays as it was
      on("pointercancel", (e) => { if (held && pointers.size === 1) { Object.assign(g, held); touch(); } release(e); });
      on("pointerleave", (e) => { if (e.pointerType === "mouse" && !pointers.size) active = false; });
      on("blur", () => { active = false; });
      on("wheel", (e) => {
        // ctrl + wheel is also what a pinch on a touch pad sends
        if (!(o.wheel === "always" || e.ctrlKey || e.metaKey || (o.wheel === "active" && active))) return;
        e.preventDefault();
        g.zoom *= Math.exp(-e.deltaY * (e.deltaMode === 1 ? 0.05 : e.ctrlKey ? 0.01 : 0.0016));
        limit(); touch();
      }, { passive: false });
      on("dblclick", () => { this.resetView(); touch(); });
      on("keydown", (e) => {
        const step = { ArrowLeft: [8, 0], ArrowRight: [-8, 0], ArrowUp: [0, 6], ArrowDown: [0, -6] }[e.key];
        if (step) { g.azimuth += step[0]; g.elevation += step[1]; }
        else if (e.key === "+" || e.key === "=") g.zoom *= 1.2;
        else if (e.key === "-") g.zoom /= 1.2;
        else if (e.key === "0" || e.key === "Home") this.resetView();
        else return;
        e.preventDefault();
        active = true;
        limit(); touch();
      });
    }

    // ================================================================ one frame
    _render() {
      const c = this.canvas, w = c.clientWidth, h = c.clientHeight || w / 2;
      if (w < 2 || h < 2) return;
      // The pixel ratio: the screen's, at most 2, and less for a very large canvas, so that the
      // off-screen pictures stay affordable (options.maxPixels, 1.6 million by default).
      const ratio = Math.min(window.devicePixelRatio || 1, 2, Math.sqrt(pick(this.options.maxPixels, 1.6e6) * [1, 0.55, 0.32][this._level] / (w * h)));
      const bw = Math.max(2, Math.round(w * ratio)), bh = Math.max(2, Math.round(h * ratio));
      if (c.width !== bw || c.height !== bh) { this.renderer.setDrawingBufferSize(bw, bh, 1); this._content = true; }
      this.pipeline.setSize(bw, bh, this._rough);
      this._aim(w, h);

      // Clear volumes (glass, resist) are drawn after everything solid, the farthest first. They
      // lie in layers one above the other, so "farthest" is decided by height.
      const eyeZ = this.camera.position.z;
      this._layers.sort(function (a, b) { return Math.abs(eyeZ - b.z) - Math.abs(eyeZ - a.z); });
      for (let i = 0; i < this._layers.length; i++) this._layers[i].objects.forEach(function (obj) { obj.renderOrder = 10 + i; });

      // The shadows are drawn again only when the content changed, and for a very large batch of
      // lines (which has to be drawn twice for it) at most six times a second.
      if (this._content) {
        const now = performance.now();
        let cost = 0;
        for (let i = 0; i < this._kit.length; i++) if (this._kit[i].shadowCost) cost += this._kit[i].shadowCost();
        if (cost > 300000 && now - this._shadowed < 160) {
          if (!this._late) this._late = setTimeout(() => { this._late = 0; this._look(); }, 170);
        } else { this.renderer.shadowMap.needsUpdate = true; this._content = false; this._shadowed = now; }
      }
      this._lights();
      this._kit.forEach(function (q) { if (q.volume) q.volume.uAt.value.copy(q.object.position); });
      this.look.shade = this._level > 0 || this.options.crevices === false ? 0 : this.radius * 0.08;
      this._reflect();
      this.pipeline.render(this.scene, this.camera, this._lasers, this.look);
      this._shown = true;
      if (this._trash && this._trash.length) {   // what reset() took out (see there)
        this._trash.forEach(function (object) { object.traverse(function (node) { if (node.geometry) node.geometry.dispose(); }); });
        this._trash = [];
        (this._stale || []).forEach(function (m) { m.dispose(); });
        this._stale = [];
      }
      this._overlay(w, h);
      for (let i = 0; i < this._drawn.length; i++) this._drawn[i]();
      // What this picture cost (stage.drawMs, and stage.drawMsBefore for the one before it): the time
      // until the browser is ready for its next frame. The drawing itself is done on the graphics
      // side, and where that is slow the next frame waits for it. A page that draws a large scene
      // reads both to decide what it can afford (one slow picture alone may be a shader that was
      // made for it).
      if (!this._probe) {
        const t = performance.now();
        this._probe = requestAnimationFrame(() => { this._probe = 0; if (!(this._away >= t) && !document.hidden) { this.drawMsBefore = this.drawMs || 0; this.drawMs = performance.now() - t; this._weigh(); } });
      }
    }

    // Where a point of the scene is on the canvas: { x, y } in CSS pixels from the top left
    // corner, and visible: false when it is behind the eye or outside the picture.
    project(p) {
      const w = this.canvas.clientWidth, h = this.canvas.clientHeight || w / 2;
      const q = v3(p).clone().project(this.camera);
      const x = (q.x * 0.5 + 0.5) * w, y = (0.5 - q.y * 0.5) * h;
      return { x: x, y: y, depth: q.z, visible: q.z > -1 && q.z < 1 && x >= 0 && x <= w && y >= 0 && y <= h };
    }
    _overlay(w, h) {
      this.over.classList.toggle("s3d-narrow", w < 520);
      if (this._bar) {
        // The bar is exact at the distance of the point the camera looks at. With the default
        // perspective, nearer things are drawn a little larger, farther ones a little smaller.
        const length = roundLength(clamp(w * 0.2, 64, 150) / this.pxPerUnit * this.unitScale);
        this._barLine.style.width = (length / this.unitScale * this.pxPerUnit).toFixed(1) + "px";
        const text = lengthText(length, this.units);
        if (this._barText.textContent !== text) { this._barText.textContent = text; this._bar.style.visibility = ""; }
      }
      // labels keep clear of the strip at the bottom that holds the status line and the scale bar
      const floor = h - 4 - (this._statusText || (this._bar && w >= 520) ? 34 : 0);
      let path = "", dots = "";
      for (let i = 0; i < this._labels.length; i++) {
        const l = this._labels[i], at = this.project(l.point);
        const show = l.visible && w >= l.minWidth && at.depth > -1 && at.depth < 1 && at.x > -40 && at.x < w + 40 && at.y > -40 && at.y < h + 40;
        l.node.style.display = show ? "" : "none";
        if (!show) continue;
        if (!l.w) { l.w = l.node.offsetWidth; l.h = l.node.offsetHeight; }
        // the top left corner of the text; it never leaves the picture
        let x = at.x - l.w / 2, y = at.y - l.h * 1.35;
        if (l.leader) {
          // The leader runs from the point to the nearest side of the text. Where the text would
          // leave the picture, it moves above or below the end of the leader, or the leader is turned.
          let dx = l.leader[0], dy = l.leader[1];
          let flat = Math.abs(dx) >= Math.abs(dy) * 0.6;   // the text stands beside the end of the leader, not above or below it
          if (flat && ((dx > 0 && at.x + dx + 6 + l.w > w - 4) || (dx < 0 && at.x + dx - 6 - l.w < 4))) {
            flat = false; dx *= 0.4;                       // no room beside it: above or below instead
            if (Math.abs(dy) < 20) dy = dy > 0 ? 22 : -22;
          }
          if ((dy < 0 && at.y + dy - l.h < 4) || (dy > 0 && at.y + dy + l.h > floor)) dy = -dy;
          const ex = at.x + dx, ey = at.y + dy;
          x = flat ? (dx > 0 ? ex + 6 : ex - 6 - l.w) : ex - l.w / 2;
          y = flat ? ey - l.h / 2 : (dy > 0 ? ey + 4 : ey - 4 - l.h);
          path += "M" + at.x.toFixed(1) + " " + at.y.toFixed(1) + "L" + ex.toFixed(1) + " " + ey.toFixed(1);
          dots += '<circle cx="' + at.x.toFixed(1) + '" cy="' + at.y.toFixed(1) + '" r="2.2"/>';
        }
        x = clamp(x, 4, Math.max(4, w - l.w - 4)); y = clamp(y, 4, Math.max(4, floor - l.h));
        l.node.style.transform = "translate(" + x.toFixed(1) + "px," + y.toFixed(1) + "px)";
      }
      const svg = '<path d="' + path + '"/>' + dots;
      if (svg !== this._svgText) { this._svg.innerHTML = svg; this._svgText = svg; }
    }
    // A line of text at the bottom left, in the monospaced face, with a dot in a colour of the
    // look ("laser", "resist", "accent" ...) or any CSS colour: what is happening right now.
    status(text, dot) {
      if (this._status.textContent !== text) this._status.textContent = text;
      this._statusText = text;
      this._status.style.setProperty("--dot", LOOK[dot] && typeof LOOK[dot] === "string" ? LOOK[dot] : dot || LOOK.accent);
      return this;
    }

    // ================================================================ the kit
    // A material by name ("polymer"), by factory (Stage3D.materials.gold) or as it is.
    material(m) {
      if (m && m.isMaterial) return m;
      const name = typeof m === "function" ? m.materialName : m || "polymer";
      if (!materials[name]) throw new Error("Stage3D: no material called " + name);
      if (!this._materials.has(name)) this._materials.set(name, materials[name]());
      return this._materials.get(name);
    }
    _add(item) {
      this._kit.push(item);
      if (item.object) this.scene.add(item.object);
      this.invalidate();
      return item;
    }
    substrate(o) { return this._add(new Substrate(this, o || {})); }
    resist(o) { return this._add(new Resist(this, o || {})); }
    laser(o) { const l = new Laser(this, o || {}); this._lasers.push(l); return this._add(l); }
    lines(o) { return this._add(new Lines(this, o || {})); }
    spheres(o) { return this._add(new Spheres(this, o || {})); }
    isosurface(field, dims, iso, bounds, o) { return this._add(new Isosurface(this, field, dims, iso, bounds, o || {})); }
    label(point, text, o) { const l = new Label(this, point, text, o || {}); this._labels.push(l); this._look(); return l; }
    // Anything else: a geometry of three.js (build it with stage.THREE) and a material.
    // options.at: a list of points; the geometry is then drawn once at each of them (an array of
    // identical unit cells costs one draw call). options.layer: for a clear body (glass, resist):
    // the height z of its middle, so that it is drawn in the right order among the other clear
    // bodies. Returns the THREE.Mesh, which you may move.
    mesh(geometry, material, o) {
      o = o || {};
      const mat = this.material(material);
      let mesh;
      if (o.at) {
        mesh = new T.InstancedMesh(geometry, mat, o.at.length);
        const m = new T.Matrix4();
        o.at.forEach(function (p, i) { mesh.setMatrixAt(i, m.makeTranslation(p[0], p[1], p[2] || 0)); });
        mesh.instanceMatrix.needsUpdate = true;
        mesh.frustumCulled = false;
      } else mesh = new T.Mesh(geometry, mat);
      mesh.castShadow = pick(o.castShadow, !mat.transparent);
      mesh.receiveShadow = pick(o.receiveShadow, !mat.transparent);
      if (o.layer !== undefined) this._layers.push({ objects: [mesh], z: o.layer, item: mesh });
      this.scene.add(mesh);
      this.invalidate();
      return mesh;
    }
    // Take something out again: what a kit function returned, a label, or an object of three.js.
    remove(item) {
      if (!item) return this;
      const drop = function (list, x) { const i = list.indexOf(x); if (i >= 0) list.splice(i, 1); };
      if (item instanceof Label) { item.node.remove(); drop(this._labels, item); this._look(); return this; }
      drop(this._kit, item); drop(this._lasers, item);
      this._layers = this._layers.filter(function (l) { return l.item !== item; });
      const object = item.isObject3D ? item : item.object;
      if (object) { this.scene.remove(object); release(object, this._materials); }
      return this.invalidate();
    }
    // Free everything: the pictures on the graphics card, the listeners, the overlay, and the
    // WebGL context itself (a page may hold only about 16). The canvas gets back what the stage
    // changed on it: tabindex, role, aria-label, the shape it was given.
    dispose() {
      if (this._disposed) return;
      this._disposed = true;
      cancelAnimationFrame(this._raf);
      clearTimeout(this._late);
      if (this._io) this._io.disconnect();
      if (this._ro) this._ro.disconnect();
      (this._off || []).forEach(function (off) { off(); });
      if (this._button) this._button.removeEventListener("click", this._onButton);
      this.canvas.removeEventListener("webglcontextlost", this._onLost);
      this.canvas.removeEventListener("webglcontextrestored", this._onRestored);
      document.removeEventListener("visibilitychange", this._onHidden);
      cancelAnimationFrame(this._probe);
      this.canvas.classList.remove("s3d-turn", "s3d-turning");
      release(this.scene, null);
      (this._trash || []).forEach(function (object) { release(object, null); });
      (this._stale || []).concat(this._kept || []).forEach(function (m) { m.dispose(); });
      this._trash = []; this._stale = []; this._kept = [];
      this._materials.forEach(function (m) { m.dispose(); });
      this._studio.dispose();
      if (this.key.shadow.map) this.key.shadow.map.dispose();
      this.pipeline.dispose();
      const gl = this.renderer.getContext();
      this.renderer.dispose();
      giveBack(this.canvas, gl);
      this.over.remove();
      unmount(this.canvas, this.wrap);
      if (this._tabbed) this.canvas.removeAttribute("tabindex");
      if (this._shaped) this.canvas.style.aspectRatio = "";
      unnameCanvas(this.canvas, this._name);
      this._frame = []; this._drawn = []; this._labels = []; this._lasers = []; this._kit = []; this._layers = [];
    }
  }
  // Free the geometry and the materials below an object (shared materials of a stage are kept).
  function release(object, keep) {
    const shared = keep ? Array.from(keep.values()) : [];
    object.traverse(function (node) {
      if (node.geometry) node.geometry.dispose();
      const list = Array.isArray(node.material) ? node.material : node.material ? [node.material] : [];
      list.forEach(function (m) { if (shared.indexOf(m) < 0) m.dispose(); });
      if (node.customDepthMaterial) node.customDepthMaterial.dispose();
    });
  }

  // ------------------------------------------------------------------ substrate
  // What the structure stands on.
  //   shape      "disc" (default) or "slab"
  //   size       the diameter of a disc, or [x, y] of a slab
  //   thickness  how much of it is drawn (default: a sixth of the size)
  //   material   "glass" (default), "silicon" or "fibre" (the end of an optical fibre: glass,
  //              with its core marked; give core: the diameter of the core)
  //   grid       the spacing of a faint grid on the surface, or 0 for none (default 1)
  //   at         the height z of the surface that carries the structure (default 0)
  //   side       "top" (default): the body lies below `at`. "bottom": it lies above, and the
  //              structure hangs from it (dip-in writing).
  //   soft       true: dark glass without a rim that fades out far beyond its size (the default
  //              for a glass disc without a thickness of its own)
  //   mirror     how strongly it mirrors what stands on it (default 1; under liquid not at all)
  //   fade       true: the side wall fades out away from the surface, which says "this is far
  //              thicker than drawn" (the default for glass; a cover slip is 170 um thick).
  //   center     [x, y] (default [0, 0])
  class Substrate {
    constructor(stage, o) {
      this.stage = stage;
      const kind = o.material || "glass", disc = o.shape !== "slab";
      const size = pick(o.size, 10), sx = disc ? size : size[0], sy = disc ? size : size[1];
      const thick = pick(o.thickness, Math.max(sx, sy) / 6), at = pick(o.at, 0), down = o.side === "bottom" ? -1 : 1;
      const fade = pick(o.fade, kind === "glass");
      const group = this.object = new T.Group();
      const center = o.center || [0, 0];
      group.position.set(center[0], center[1], at);
      group.scale.z = down; // "bottom": the same body, mirrored to lie above the surface
      this.z = at; this.thickness = thick; this.down = down; this.reach = Math.min(sx, sy) / 2;
      // "soft": the glass has no visible rim. It goes on beyond the disc and fades into the dark, as
      // a cover slip does that is far wider than the picture.
      const soft = pick(o.soft, disc && kind === "glass" && fade && down > 0 && o.thickness === undefined);
      this.soft = soft;
      const far = soft ? 3 * sx / 2 : sx / 2;
      this.mirror = pick(o.mirror, soft ? 1 : 0.7);   // how strongly it mirrors what stands on it, 0 for not at all

      // the body: a wall around, and a far face unless it fades out
      const clear = kind !== "silicon";
      const mat = this.material = clear ? materials.glass(o.look) : materials.silicon(o.look);
      mat.polygonOffset = true; mat.polygonOffsetFactor = 1; mat.polygonOffsetUnits = 1;   // what is printed on the surface wins over the surface
      const grid = pick(o.grid, 1), core = kind === "fibre" ? pick(o.core, size * 0.066) / 2 : 0;
      const marks = { uGrid: { value: grid }, uCore: { value: core }, uThick: { value: thick }, uFade: { value: fade ? 1 : 0 }, uInk: { value: color("glass").lerp(new T.Color(1, 1, 1), 0.35) },
        uSoft: { value: soft ? far : 0 }, uDisc: { value: sx / 2 }, uMirror: { value: 0 }, tMirror: { value: null }, uMirrorVP: { value: new T.Matrix4() }, uMirrorTexel: { value: new T.Vector2() } };
      this.marks = marks;
      // The surface carries a grid (and the core of a fibre), drawn by the shader so that the
      // lines stay one pixel wide at any zoom; the wall fades with depth.
      const before = mat.onBeforeCompile;
      mat.onBeforeCompile = function (shader) {
        if (before) before(shader);
        Object.assign(shader.uniforms, marks);
        shader.vertexShader = shader.vertexShader.replace("void main() {", "varying vec3 vPlace; varying vec4 vMirror; uniform mat4 uMirrorVP;\nvoid main() {\nvPlace = position; vMirror = uMirrorVP * modelMatrix * vec4( position, 1.0 );");
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", "varying vec3 vPlace; varying vec4 vMirror;\nuniform float uGrid, uCore, uThick, uFade, uSoft, uDisc, uMirror;\nuniform sampler2D tMirror; uniform vec2 uMirrorTexel;\nuniform vec3 uInk;\nvoid main() {")
          .replace("#include <dithering_fragment>", [
            "#include <dithering_fragment>",
            "float sMark = 0.0, sKeep = 1.0;",
            "if ( vPlace.z > - 1.0e-4 * uThick ) {",
            "  if ( uSoft > 0.0 ) {     // polished dark glass with a pool of light around the middle, no rim",
            "    float r = length( vPlace.xy );",
            "    sKeep = 1.0 - smoothstep( 0.55 * uDisc, uSoft, r ); sKeep *= sKeep;",
            "    float pool = exp( - 1.6 * r * r / ( uDisc * uDisc ) );",
            "    vec3 deep = mix( vec3( 0.0035, 0.0045, 0.009 ), vec3( 0.017, 0.021, 0.036 ), pool ) + totalDiffuse * 0.012;",
            clear ? "    gl_FragColor = vec4( ( deep + gMirror * 0.1 ) * sKeep, 0.9 * sKeep );" : "",
            "  }",
            "  if ( uMirror > 0.0 ) {   // the mirror image of what stands on it, stronger at a glancing angle",
            "    vec2 at = vMirror.xy / vMirror.w * 0.5 + 0.5;",
            "    vec4 seen = 0.28 * texture2D( tMirror, at );",
            "    for ( int i = 0; i < 6; i ++ ) { float a = float( i ) * 1.0472; seen += 0.12 * texture2D( tMirror, at + uMirrorTexel * 1.6 * vec2( cos( a ), sin( a ) ) ); }",
            "    float cosine = saturate( abs( dot( normal, normalize( vViewPosition ) ) ) );",
            "    float share = uMirror * sKeep * ( 0.07 + 0.93 * pow( 1.0 - cosine, 4.0 ) );",
            "    gl_FragColor.rgb += min( seen.rgb, vec3( 0.9 ) ) * share;",
            "    gl_FragColor.a = saturate( gl_FragColor.a + 0.5 * share * seen.a );",
            "  }",
            "  if ( uGrid > 0.0 ) {",
            "    vec2 q = vPlace.xy / uGrid, w = max( fwidth( q ), vec2( 1.0e-6 ) );",
            "    vec2 d = abs( fract( q - 0.5 ) - 0.5 ) / w;",
            "    sMark = ( 1.0 - min( min( d.x, d.y ), 1.0 ) ) * ( 1.0 - smoothstep( 0.2, 0.5, max( w.x, w.y ) ) ) * 0.42 * sKeep * ( uSoft > 0.0 ? 0.08 + 0.62 * exp( - 1.6 * dot( vPlace.xy, vPlace.xy ) / ( uDisc * uDisc ) ) : 1.0 );",
            "  }",
            "  if ( uCore > 0.0 ) {",
            "    float r = length( vPlace.xy ), wr = max( fwidth( r ), 1.0e-6 );",
            "    sMark = max( sMark, 1.0 - min( abs( r - uCore ) / wr, 1.0 ) ) + 0.35 * ( 1.0 - smoothstep( uCore - wr, uCore + wr, r ) );",
            "  }",
            "} else if ( uFade > 0.5 ) {",
            "  float keep = 1.0 - smoothstep( 0.0, 1.0, - vPlace.z / uThick );",
            "  gl_FragColor *= keep * keep;",
            "}",
            clear ? "gl_FragColor += vec4( uInk, 1.0 ) * sMark * 0.16;" : "gl_FragColor.rgb += uInk * sMark * 0.12;",
          ].join("\n"));
      };
      mat.customProgramCacheKey = function () { return "s3d-substrate-" + kind; };

      // one mesh: the surface at z = 0, the wall below it, and the far face
      const parts = [];
      const top = disc ? new T.CircleGeometry(far, 96) : new T.PlaneGeometry(sx, sy);
      parts.push(top);
      let wall;
      if (disc) { wall = new T.CylinderGeometry(sx / 2, sx / 2, thick, 96, 1, true); wall.rotateX(Math.PI / 2); wall.translate(0, 0, -thick / 2); }
      else { wall = openBox(sx, sy, thick); }
      if (!soft) parts.push(wall);
      if (!fade && !soft) { const under = top.clone(); under.rotateX(Math.PI); under.translate(0, 0, -thick); parts.push(under); }
      const body = new T.Mesh(merge(parts), mat);
      body.receiveShadow = !clear;
      group.add(body);
      this.body = body;
      if (clear) stage._layers.push({ objects: [body], z: at - down * thick / 2, item: this });

      // Shadows fall on the surface: a layer just above it that is dark where the key light is
      // blocked and invisible elsewhere. On glass a real shadow would be fainter; here it is what
      // makes the structure stand on something.
      if (o.shadow !== false && (down > 0 || soft)) {
        const catcher = new T.Mesh(top.clone(), new T.ShadowMaterial({ color: 0x04050d, opacity: pick(o.shadow, soft ? 0.72 : clear ? 0.5 : 0.6), depthWrite: false,
          polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
        catcher.position.z = 1e-3 * thick;
        catcher.receiveShadow = true;
        group.add(catcher);
        stage._layers.push({ objects: [catcher], z: at + down * 1e-3 * thick, item: this });
      }
      parts.concat([wall]).forEach(function (g) { g.dispose(); });
    }
  }
  // The four side walls of a box of sx x sy, from z = -h up to z = 0, without lid and floor.
  function openBox(sx, sy, h) {
    const g = new T.BoxGeometry(sx, sy, h);
    g.translate(0, 0, -h / 2);
    const index = g.index.array, keep = [];
    // a box of three.js lists its faces in the order +x, -x, +y, -y, +z, -z, six indices each
    for (let i = 0; i < 24; i++) keep.push(index[i]);
    g.setIndex(keep);
    return g;
  }
  // A body of revolution around the z axis from a profile of [radius, z] points, bottom first, with
  // sharp edges where the profile has corners of more than 40 degrees.
  function lathe(profile) {
    const parts = [];
    let run = [profile[0]];
    for (let i = 1; i < profile.length; i++) {
      run.push(profile[i]);
      const p = profile[i], q = profile[i + 1], o = profile[i - 1];
      if (!q || Math.abs(Math.atan2((p.x - o.x) * (q.y - p.y) - (p.y - o.y) * (q.x - p.x), (p.x - o.x) * (q.x - p.x) + (p.y - o.y) * (q.y - p.y))) > 40 * RAD) {
        parts.push(new T.LatheGeometry(run, 96)); run = [p];
      }
    }
    const g = merge(parts);
    parts.forEach(function (x) { x.dispose(); });
    g.rotateX(Math.PI / 2);
    return g;
  }
  // Several geometries as one (positions, normals, indices): one draw call instead of many.
  function merge(parts) {
    let count = 0, tris = 0;
    parts.forEach(function (g) { count += g.attributes.position.count; tris += g.index ? g.index.count : g.attributes.position.count; });
    const position = new Float32Array(count * 3), normal = new Float32Array(count * 3), index = new Uint32Array(tris);
    let v = 0, t = 0;
    parts.forEach(function (g) {
      position.set(g.attributes.position.array, v * 3);
      normal.set(g.attributes.normal.array, v * 3);
      if (g.index) for (let i = 0; i < g.index.count; i++) index[t++] = g.index.array[i] + v;
      else for (let i = 0; i < g.attributes.position.count; i++) index[t++] = i + v;
      v += g.attributes.position.count;
    });
    const out = new T.BufferGeometry();
    out.setAttribute("position", new T.BufferAttribute(position, 3));
    out.setAttribute("normal", new T.BufferAttribute(normal, 3));
    out.setIndex(new T.BufferAttribute(index, 1));
    return out;
  }

  // ------------------------------------------------------------------ resist
  // The liquid photoresist: a clear amber volume.
  //   shape   "disc" (default), "slab", or "drop" (a spherical cap, as a drop of resist really is)
  //   size    the diameter, or [x, y] of a slab
  //   height  how high it stands
  //   at      the height z of the surface it sits on (default 0); side: "bottom" lets it hang
  //   center  [x, y]
  //   look    options for its material, e.g. { color: "#aab4ff", opacity: 0.06 } for another
  //           clear liquid (immersion oil)
  // setLevel(h) lowers the surface (development drains it), setOpacity(a) fades it (1 is the
  // normal look, 0 is gone).
  class Resist {
    constructor(stage, o) {
      this.stage = stage;
      const shape = o.shape || "disc", size = pick(o.size, 10), sx = Array.isArray(size) ? size[0] : size, sy = Array.isArray(size) ? size[1] : size;
      this.height = pick(o.height, 4); this.level = this.height; this.opacity = 1;
      this.at = pick(o.at, 0); this.down = o.side === "bottom" ? -1 : 1;
      let g, rim = null;
      if (shape === "slab") { g = new T.BoxGeometry(sx, sy, 1); g.translate(0, 0, 0.5); }
      else if (shape === "drop") {
        // The cap of a sphere. In units of the height, its base has the radius a and the sphere the
        // radius R; it is built 1 high (setLevel stretches it to the height) and widened to the size.
        const a = sx / 2 / this.height, R = (a * a + 1) / 2, angle = Math.acos((R - 1) / R);
        g = new T.SphereGeometry(R, 72, 24, 0, Math.PI * 2, 0, angle);
        g.rotateX(Math.PI / 2); g.translate(0, 0, 1 - R); g.scale(this.height, this.height, 1);
        const floor = new T.CircleGeometry(sx / 2, 72); floor.rotateX(Math.PI);
        const both = merge([g, floor]); g.dispose(); floor.dispose(); g = both;
      } else {
        // the edge of a real puddle is round, and that round edge is what catches the light
        const R0 = sx / 2, b = Math.min(0.16 * this.height, 0.12 * R0), up = b / this.height, turn = [new T.Vector2(1e-4 * R0, 0), new T.Vector2(R0, 0)];
        for (let i = 0; i <= 8; i++) { const a = i / 8 * Math.PI / 2; turn.push(new T.Vector2(R0 - b * (1 - Math.cos(a)), 1 - up * (1 - Math.sin(a)))); }
        turn.push(new T.Vector2(1e-4 * R0, 1));
        g = lathe(turn);
      }
      const group = this.object = new T.Group();
      const center = o.center || [0, 0];
      group.position.set(center[0], center[1], this.at);
      this.material = materials.resist(o.look);
      if (shape !== "drop") this._deep(sx / 2, sy / 2, shape === "slab");
      this.body = new T.Mesh(g, this.material);
      group.add(this.body);
      // the edge of the liquid surface: one thin bright line, which is how a meniscus catches the light
      if (shape !== "drop") {
        const pts = [], edge = sx / 2 - Math.min(0.16 * this.height, 0.06 * sx);
        if (shape === "slab") [[-1, -1], [1, -1], [1, 1], [-1, 1]].forEach(function (c) { pts.push(new T.Vector3(c[0] * sx / 2, c[1] * sy / 2, 1)); });
        else for (let i = 0; i < 128; i++) pts.push(new T.Vector3(Math.cos(i / 128 * 2 * Math.PI) * edge, Math.sin(i / 128 * 2 * Math.PI) * edge, 1));
        rim = new T.LineLoop(new T.BufferGeometry().setFromPoints(pts), new T.LineBasicMaterial({ color: this.material.color.clone().multiplyScalar(1.1), transparent: true, opacity: 0.28, depthWrite: false }));
        group.add(rim);
      }
      this.rim = rim;
      this._fit();
      stage._layers.push({ objects: rim ? [this.body, rim] : [this.body], z: this.at + this.down * this.height / 2, item: this });
    }
    // A liquid is darker where one looks through more of it. For a disc and a slab the way of the
    // line of sight through the liquid is worked out for every pixel, and the liquid absorbs along it
    // (Beer and Lambert). It is kept thin on purpose: what is written inside has to be seen, and a few
    // micrometres of resist are almost clear.
    _deep(rx, ry, slab) {
      const m = this.material, before = m.onBeforeCompile, key = m.customProgramCacheKey();
      const u = this.volume = { uAt: { value: new T.Vector3() }, uHalfSize: { value: new T.Vector3(rx, ry, slab ? 1 : 0) }, uLevel: { value: this.height }, uThick: { value: 2 * Math.max(rx, ry) } };
      m.side = T.FrontSide;
      m.onBeforeCompile = function (shader) {
        before(shader);
        Object.assign(shader.uniforms, u);
        shader.vertexShader = shader.vertexShader.replace("void main() {", "varying vec3 vLiquid;\nvoid main() {\nvLiquid = ( modelMatrix * vec4( position, 1.0 ) ).xyz;");
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", "varying vec3 vLiquid; uniform vec3 uAt; uniform vec3 uHalfSize; uniform float uLevel; uniform float uThick;\nvoid main() {")
          .replace("float gBody = saturate(", [
            "vec3 lqP = vLiquid - uAt, lqD = isOrthographic ? - vec3( viewMatrix[ 0 ][ 2 ], viewMatrix[ 1 ][ 2 ], viewMatrix[ 2 ][ 2 ] ) : normalize( vLiquid - cameraPosition );",
            "lqD += vec3( 1.0e-5 );",
            "float lqZ = ( ( lqD.z > 0.0 ? max( uLevel, 0.0 ) : min( uLevel, 0.0 ) ) - lqP.z ) / lqD.z, lqS;",
            "if ( uHalfSize.z > 0.5 ) { vec2 q = ( sign( lqD.xy ) * uHalfSize.xy - lqP.xy ) / lqD.xy; lqS = min( q.x, q.y ); }",
            "else { float a = dot( lqD.xy, lqD.xy ), b = dot( lqP.xy, lqD.xy ); lqS = ( - b + sqrt( max( b * b - a * ( dot( lqP.xy, lqP.xy ) - uHalfSize.x * uHalfSize.x ), 0.0 ) ) ) / a; }",
            "float lqWay = max( 0.0, min( lqZ, lqS ) ) / uThick;",
            "diffuseColor.a = 1.0 - exp( - diffuseColor.a * ( 0.5 + 2.6 * lqWay ) );",
            "diffuseColor.rgb = pow( max( diffuseColor.rgb, vec3( 0.0 ) ), vec3( 0.75 + 0.9 * lqWay ) );",
            "float gBody = saturate(",
          ].join("\n"))
          // the side wall is where the picture stops, not a wall of glass: only the free surface mirrors the lamps
          .replace("vec3 gDeep", "gMirror *= smoothstep( 0.05, 0.6, abs( dot( normal, viewMatrix[ 2 ].xyz ) ) );\nvec3 gDeep");
      };
      m.customProgramCacheKey = function () { return key + "-volume"; };
    }
    _fit() {
      if (this.volume) this.volume.uLevel.value = this.down * Math.max(this.level, 1e-5);
      this.object.scale.z = this.down * Math.max(this.level, 1e-5);
      this.object.visible = !this.hidden && this.level > 1e-4 && this.opacity > 0.003;
      this.material.userData.glassy.value = this.opacity;
      if (this.rim) this.rim.material.opacity = 0.28 * this.opacity;
    }
    show(on) { this.hidden = on === false; this._fit(); this.stage.invalidate(); return this; }
    setLevel(h) { h = clamp(h, 0, this.height * 4); if (h !== this.level) { this.level = h; this._fit(); this.stage.invalidate(); } return this; }
    setOpacity(a) { a = clamp(a, 0, 1); if (a !== this.opacity) { this.opacity = a; this._fit(); this.stage.invalidate(); } return this; }
  }

  // ------------------------------------------------------------------ laser
  // The focused beam.
  //   na, n       numerical aperture, and the refractive index where the focus is. The half
  //               angle of the cone is asin(na / n): 67 degrees for 1.4 in 1.52.
  //   from        "below" (default: through the substrate, the oil-immersion way) or "above"
  //   voxel       [width, height] of the voxel at full power (default [0.26, 0.62], the course's
  //               drawing value for a hardened voxel, see voxelSize above): the focus
  //               glows in this shape
  //   length      how far the cone is drawn towards the objective (default: the size of the view)
  //   beyond      how far past the focus (default 0.35 x length)
  //   fade        from this share of the length on the cone fades out (default 0.45); 1 ends it
  //               sharply, at a lens
  //   falloff     how fast the cone gets fainter away from the focus (default 1.5; 0.5 keeps it
  //               visible all the way to a lens)
  //   interfaces  [{ z, n }, ...]: beyond the plane z, on the objective's side of it, the
  //               refractive index is n. The cone bends there as Snell's law says, e.g. an air
  //               objective below glass: interfaces: [{ z: -170, n: 1 }].
  //   beam        the brightness of the cone alone, next to the focus (default 1)
  // focusAt([x, y, z]) moves the focus; setPower(p) with p from 0 to 1 sets the brightness: the
  // cone follows p, the glow of the focus p squared, as two-photon absorption does.
  class Laser {
    constructor(stage, o) {
      this.stage = stage;
      this.na = pick(o.na, 1.4); this.n = pick(o.n, 1.52);
      this.dir = o.from === "above" ? 1 : -1; // z of the unit vector from the focus to the objective
      this.voxel = o.voxel || [0.26, 0.62];
      this.length = pick(o.length, stage.radius * 2);
      this.beyond = pick(o.beyond, this.length * 0.35);
      this.fade = pick(o.fade, 0.45);
      this.falloff = pick(o.falloff, 1.5);
      this.interfaces = (o.interfaces || []).slice();
      this.focus = new T.Vector3(0, 0, 0);
      this.power = 1;
      this.visible = true;
      this.color = color(o.color || "laser");
      this.brightness = pick(o.brightness, 1);
      this.beam = pick(o.beam, 1);
    }
    // the half angle of the cone in degrees, in the medium of the focus or in a medium of index n
    angle(n) { return coneAngle(this.na, n || this.n); }
    focusAt(p) {
      const q = v3(p);
      if (!q.equals(this.focus)) { this.focus.copy(q); this.stage.invalidate(); }
      return this;
    }
    setPower(p) { p = clamp(p, 0, 1); if (p !== this.power) { this.power = p; this.stage.invalidate(); } return this; }
    // Change what the laser was made with: any of { na, n, voxel, length, beyond, fade, falloff, interfaces, brightness, beam }.
    set(o) {
      ["na", "n", "voxel", "length", "beyond", "fade", "falloff", "interfaces", "brightness", "beam"].forEach((key) => { if (o[key] !== undefined) this[key] = o[key]; });
      this.stage.invalidate();
      return this;
    }
    show(on) { on = on !== false; if (this.visible !== on) { this.visible = on; this.stage.invalidate(); } return this; }
    // Fill the uniforms of the laser pass. False when there is nothing to draw.
    fill(u) {
      if (!this.visible || this.power <= 0) return false;
      const p2 = this.power * this.power;
      // The glow of the focus is a Gaussian whose centre is CORE times brighter than white. It
      // falls to white (the edge of what the screen shows as the bright core) exactly on the
      // surface of the voxel. At lower power the core shrinks, as the voxel does.
      const CORE = 14, fall = Math.sqrt(Math.log(CORE));
      u.uFocus.value.copy(this.focus);
      u.uAxis.value.set(0, 0, this.dir);
      u.uColor.value.copy(this.color);
      u.uVox.value.set(this.voxel[0] / 2 / fall, this.voxel[0] / 2 / fall, this.voxel[1] / 2 / fall);
      u.uCore.value = CORE * p2 * this.brightness;
      u.uBeam.value = 2.2 * this.power * this.brightness * this.beam;
      u.uWaist.value = this.voxel[0] / 2;
      u.uLength.value = this.length;
      u.uBeyond.value = this.beyond;
      u.uFade.value = this.fade;
      u.uFalloff.value = this.falloff;
      // The pieces of the cone. s is the distance from the focus along the axis, positive towards
      // the objective. Each piece is a cone of its own: radius = tan(angle) x (s - apex).
      const tan = (n) => Math.tan(Math.asin(clamp(this.na / n, 0, 0.9995)));
      const pieces = u.uPiece.value;
      let count = 0, start = 0, radius = 0, t = tan(this.n);
      const cuts = this.interfaces
        .map((f) => ({ s: (f.z - this.focus.z) * this.dir, n: f.n }))
        .filter((f) => f.s > 0 && f.s < this.length)
        .sort(function (a, b) { return a.s - b.s; })
        .slice(0, 2);
      cuts.push({ s: this.length, n: 0 });
      for (let i = 0; i < cuts.length; i++) {
        pieces[count++].set(t * t, start - radius / t, start, cuts[i].s);
        radius += t * (cuts[i].s - start);
        start = cuts[i].s;
        if (cuts[i].n) t = tan(cuts[i].n);
      }
      pieces[count++].set(Math.pow(tan(this.n), 2), 0, -this.beyond, 0); // past the focus
      u.uPieces.value = count;
      return true;
    }
  }

  // ------------------------------------------------------------------ lines
  // What the focus has written: a batch of straight segments, drawn in one call.
  //
  // The cross-section is that of the voxel: an ellipse, `width` across and `height` along z.
  // To be exact, a segment is the volume the voxel sweeps on its way from a to b. A horizontal
  // line therefore has the full ellipse as its cross-section, a vertical line is a round pillar
  // of diameter `width`, and every end is rounded like the voxel. (In the space where the voxel
  // is a unit sphere, the swept volume is a capsule; the vertex shader builds it there.)
  //
  //   width, height   of the voxel (default 0.26, 0.62: the course's drawing value, see voxelSize above)
  //   material        "polymer" (default), "gold", ... or a MeshStandardMaterial of your own
  //   capacity        how many segments to make room for at first (it grows by itself)
  //   detail          corners around the cross-section (default 12; 6 above 20 000 segments)
  //
  // add(a, b) adds a segment and returns its number; path(points) adds a polyline.
  // setProgress(n) shows the first n segments, the last one partly when n is not whole.
  //
  // Every segment is in one of three states, and the batch can move them together:
  //   latent     exposed, still in the liquid resist: faint and amber        develop(0)
  //   hot        just exposed: bright                                         setHot(length)
  //   polymer    developed: clear honey                                      develop(1), the default
  // develop(u) blends all segments from latent (0) to polymer (1). developAbove(z, soft) develops
  // only what lies above the height z: pass the falling level of the resist. setHot(length)
  // makes the last `length` segments behind the head of the writing glow (0 switches it off).
  // setState(i, state, j) sets segments i to j by hand: "latent", "hot" or "polymer".
  class Lines {
    constructor(stage, o) {
      this.stage = stage;
      this.width = pick(o.width, 0.26); this.height = pick(o.height, 0.62);
      this.count = 0; this.progress = 0; this._all = true;
      this.capacity = Math.max(16, o.capacity || 256);
      const detail = o.detail || (this.capacity > 20000 ? 6 : 12), rings = this.capacity > 20000 ? 1 : 3;

      // one capsule along x, as offsets on a unit sphere: its first half belongs to the start of
      // the segment (aEnd = 0), its second half to the end (aEnd = 1)
      const pos = [], end = [], index = [], rows = [];
      for (let j = 0; j <= rings; j++) rows.push([(-1 + j / rings) * Math.PI / 2, 0]);
      for (let j = 0; j <= rings; j++) rows.push([(j / rings) * Math.PI / 2, 1]);
      rows.forEach(function (row) {
        for (let i = 0; i < detail; i++) {
          const phi = (i / detail) * 2 * Math.PI;
          pos.push(Math.sin(row[0]), Math.cos(row[0]) * Math.cos(phi), Math.cos(row[0]) * Math.sin(phi));
          end.push(row[1]);
        }
      });
      for (let r = 0; r < rows.length - 1; r++) {
        for (let i = 0; i < detail; i++) {
          const a = r * detail + i, b = r * detail + (i + 1) % detail, c = a + detail, d = b + detail;
          index.push(a, b, c, b, d, c);
        }
      }
      this._triangles = index.length / 3;   // of one segment
      const g = this.geometry = new T.InstancedBufferGeometry();
      g.setAttribute("position", new T.Float32BufferAttribute(pos, 3));
      g.setAttribute("normal", new T.Float32BufferAttribute(pos, 3)); // replaced in the shader; three.js wants one
      g.setAttribute("aEnd", new T.Float32BufferAttribute(end, 1));
      g.setIndex(index);
      g.instanceCount = 0;
      this._room(this.capacity);

      this.uniforms = {
        uHalf: { value: new T.Vector3(this.width / 2, this.width / 2, this.height / 2) },
        uProgress: { value: 0 },
        uHot: { value: 0 },
        uDevelop: { value: new T.Vector3(1, 1e9, 0.3) }, // all developed; the level above which; its softness
        uLatent: { value: color("latent") },
        uGlow: { value: color("hot").multiplyScalar(pick(o.glow, 12)) },
      };
      const uniforms = this.uniforms;
      // the vertex shader, shared by the picture and by the shadow
      const head = [
        "attribute vec3 aA; attribute vec3 aB; attribute vec2 aState; attribute float aEnd;",
        "uniform vec3 uHalf; uniform float uProgress; uniform float uHot; uniform vec3 uDevelop;",
        "varying float vHeat; varying float vDeveloped;",
        "void main() {",
        "  float lnShown = clamp( uProgress - float( gl_InstanceID ), 0.0, 1.0 );  // how much of this segment is written",
        "  vec3 lnA = aA / uHalf, lnB = mix( aA, aB, lnShown ) / uHalf;          // the space in which the voxel is a unit sphere",
        "  vec3 lnT = lnB - lnA; float lnLength = length( lnT );",
        "  lnT = lnLength > 1.0e-6 ? lnT / lnLength : vec3( 1.0, 0.0, 0.0 );",
        "  vec3 lnU = abs( lnT.z ) < 0.9999 ? normalize( cross( vec3( 0.0, 0.0, 1.0 ), lnT ) ) : vec3( 1.0, 0.0, 0.0 );",
        "  vec3 lnN = position.x * lnT + position.y * lnU + position.z * cross( lnT, lnU );",
        "  vec3 lnPlace = ( mix( lnA, lnB, aEnd ) + lnN ) * uHalf;",
        "  float lnAge = uProgress - float( gl_InstanceID ) - aEnd * lnShown;       // in segments, 0 at the head",
        "  vHeat = max( aState.y, uHot > 0.0 ? clamp( 1.0 - lnAge / uHot, 0.0, 1.0 ) : 0.0 );",
        "  vDeveloped = max( max( aState.x, uDevelop.x ), smoothstep( uDevelop.y - uDevelop.z, uDevelop.y + uDevelop.z, lnPlace.z ) );",
      ].join("\n");
      const base = stage.material(o.material || "polymer");
      const mat = this.material = base.clone();
      mat.onBeforeCompile = function (shader) {
        shade(shader);
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader
          .replace("void main() {", head)
          .replace("#include <beginnormal_vertex>", "vec3 objectNormal = normalize( lnN / uHalf );")
          .replace("#include <begin_vertex>", "vec3 transformed = lnPlace;");
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", "uniform vec3 uLatent; uniform vec3 uGlow;\nvarying float vHeat; varying float vDeveloped;\nvoid main() {")
          .replace("#include <color_fragment>", "#include <color_fragment>\ndiffuseColor.rgb = mix( uLatent, diffuseColor.rgb, vDeveloped );")
          .replace("#include <roughnessmap_fragment>", "#include <roughnessmap_fragment>\nroughnessFactor = mix( 0.95, roughnessFactor, vDeveloped );")
          .replace("#include <metalnessmap_fragment>", "#include <metalnessmap_fragment>\nmetalnessFactor *= vDeveloped;")
          .replace("#include <emissivemap_fragment>", "#include <emissivemap_fragment>\ntotalEmissiveRadiance += ( uGlow * pow( vHeat, 4.0 ) + vec3( 4.4, 0.28, 0.75 ) * vHeat * vHeat * ( 1.0 - vHeat ) );")
          // latent polymer: a clear body with bright edges, so that it stands out in the clear liquid
          .replace("#include <opaque_fragment>", "outgoingLight = mix( uLatent * ( 0.06 + 1.5 * pow( 1.0 - saturate( abs( dot( normal, normalize( vViewPosition ) ) ) ), 2.0 ) ) + totalDiffuse * 0.42 + totalSpecular * 1.3 + totalEmissiveRadiance, outgoingLight, vDeveloped );\n#include <opaque_fragment>");
      };
      mat.customProgramCacheKey = function () { return "s3d-lines"; };
      // The shadow: the same shape. Latent lines throw none: in the liquid they are nearly invisible.
      const depth = new T.MeshDepthMaterial();
      depth.onBeforeCompile = function (shader) {
        Object.assign(shader.uniforms, uniforms);
        shader.vertexShader = shader.vertexShader.replace("void main() {", head).replace("#include <begin_vertex>", "vec3 transformed = lnPlace;");
        shader.fragmentShader = shader.fragmentShader
          .replace("void main() {", "varying float vHeat; varying float vDeveloped;\nvoid main() {\nif ( vDeveloped < 0.5 ) discard;");
      };
      depth.customProgramCacheKey = function () { return "s3d-lines-depth"; };
      const mesh = this.object = new T.Mesh(g, mat);
      mesh.customDepthMaterial = depth;
      mesh.frustumCulled = false; // the shader moves the vertices; three.js cannot know where to
      mesh.castShadow = o.castShadow !== false;
      mesh.receiveShadow = o.receiveShadow !== false;
    }
    // how many triangles the shadow of this batch costs (the stage renews heavy shadows less often)
    shadowCost() { return this.object.visible && this.object.castShadow ? this.geometry.instanceCount * this._triangles : 0; }
    // make room for n segments, keeping what is there
    _room(n) {
      const grow = function (old, size) { const a = new Float32Array(n * size); if (old) a.set(old); return a; };
      this.a = grow(this.a, 3); this.b = grow(this.b, 3); this.state = grow(this.state, 2);
      const g = this.geometry;
      ["aA", "aB", "aState"].forEach(function (name) { if (g.attributes[name]) g.deleteAttribute(name); });
      g.dispose(); // the buffers on the graphics card are made anew with the larger arrays
      g.setAttribute("aA", new T.InstancedBufferAttribute(this.a, 3));
      g.setAttribute("aB", new T.InstancedBufferAttribute(this.b, 3));
      g.setAttribute("aState", new T.InstancedBufferAttribute(this.state, 2));
      this.capacity = n;
    }
    _changed() {
      const g = this.geometry;
      g.attributes.aA.needsUpdate = true; g.attributes.aB.needsUpdate = true; g.attributes.aState.needsUpdate = true;
      if (this._all) this.progress = this.count;
      g.instanceCount = Math.min(this.count, Math.ceil(this.progress));
      this.uniforms.uProgress.value = this.progress;
      this.stage.invalidate();
    }
    add(a, b) {
      if (this.count === this.capacity) this._room(this.capacity * 2);
      const i = this.count++;
      this.a[i * 3] = a[0]; this.a[i * 3 + 1] = a[1]; this.a[i * 3 + 2] = a[2] || 0;
      this.b[i * 3] = b[0]; this.b[i * 3 + 1] = b[1]; this.b[i * 3 + 2] = b[2] || 0;
      this.state[i * 2] = 0; this.state[i * 2 + 1] = 0;
      this._changed();
      return i;
    }
    // a polyline through the points; closed: back to the first one. Returns the number of its first segment.
    path(points, closed) {
      const first = this.count;
      for (let i = 1; i < points.length; i++) this.add(points[i - 1], points[i]);
      if (closed && points.length > 2) this.add(points[points.length - 1], points[0]);
      return first;
    }
    clear() { this.count = 0; this._changed(); return this; }
    setProgress(n) {
      n = clamp(n, 0, this.count);
      if (n === this.progress && !this._all) return this;
      this._all = false; this.progress = n;
      this.geometry.instanceCount = Math.min(this.count, Math.ceil(n));
      this.uniforms.uProgress.value = n;
      this.stage.invalidate();
      return this;
    }
    // Where the head of the writing is for a progress n (default: the current one): put the focus there.
    pointAt(n) {
      n = clamp(n === undefined ? this.progress : n, 0, this.count);
      if (!this.count) return [0, 0, 0];
      const i = Math.min(this.count - 1, Math.floor(n)), u = Math.min(1, n - i), a = this.a, b = this.b;
      return [a[i * 3] + (b[i * 3] - a[i * 3]) * u, a[i * 3 + 1] + (b[i * 3 + 1] - a[i * 3 + 1]) * u, a[i * 3 + 2] + (b[i * 3 + 2] - a[i * 3 + 2]) * u];
    }
    setHot(length) { if (length !== this.uniforms.uHot.value) { this.uniforms.uHot.value = Math.max(0, length); this.stage.invalidate(); } return this; }
    develop(u) { u = clamp(u, 0, 1); if (u !== this.uniforms.uDevelop.value.x) { this.uniforms.uDevelop.value.x = u; this.stage.invalidate(); } return this; }
    developAbove(z, soft) {
      const d = this.uniforms.uDevelop.value, s = pick(soft, this.height / 2);
      if (z !== d.y || s !== d.z) { d.y = z; d.z = s; this.stage.invalidate(); }
      return this;
    }
    setState(i, state, j) {
      const s = state === "polymer" ? [1, 0] : state === "hot" ? [0, 1] : state === "latent" ? [0, 0] : state;
      for (let k = i; k <= pick(j, i) && k < this.count; k++) { this.state[k * 2] = s[0]; this.state[k * 2 + 1] = s[1]; }
      this.geometry.attributes.aState.needsUpdate = true;
      this.stage.invalidate();
      return this;
    }
  }

  // ------------------------------------------------------------------ spheres
  // Many balls or ellipsoids in one draw call: single voxels, cells, particles.
  //   size       the diameter, or [width, height] for an ellipsoid that is longer along z (a voxel)
  //   material   as for lines;  capacity: how many to make room for (it grows by itself)
  // add([x, y, z], { scale, color }) returns its number; move(i, p, options) changes one;
  // setProgress(n) shows the first n; clear() removes all.
  class Spheres {
    constructor(stage, o) {
      this.stage = stage;
      const size = pick(o.size, 0.3);
      this.size = Array.isArray(size) ? size : [size, size];
      this.count = 0; this.capacity = 0; this._all = true; this.progress = 0;
      this.geometry = new T.SphereGeometry(0.5, o.detail || 20, Math.round((o.detail || 20) * 0.6));
      this.geometry.rotateX(Math.PI / 2);
      this.material = stage.material(o.material || "polymer");
      this.object = new T.Group();
      this._matrix = new T.Matrix4(); this._color = new T.Color();
      this._room(Math.max(16, o.capacity || 256));
    }
    _room(n) {
      const old = this.mesh;
      const mesh = new T.InstancedMesh(this.geometry, this.material, n);
      mesh.frustumCulled = false; mesh.castShadow = true; mesh.receiveShadow = true;
      if (old) {
        mesh.instanceMatrix.array.set(old.instanceMatrix.array);
        if (old.instanceColor) { mesh.setColorAt(0, this._color.set(1, 1, 1)); mesh.instanceColor.array.fill(1); mesh.instanceColor.array.set(old.instanceColor.array); }
        this.object.remove(old); old.dispose();
      }
      mesh.count = old ? old.count : 0;
      this.mesh = mesh; this.capacity = n;
      this.object.add(mesh);
    }
    move(i, p, o) {
      o = o || {};
      const s = pick(o.scale, 1);
      this._matrix.makeScale(this.size[0] * s, this.size[0] * s, this.size[1] * s).setPosition(p[0], p[1], p[2] || 0);
      this.mesh.setMatrixAt(i, this._matrix);
      this.mesh.instanceMatrix.needsUpdate = true;
      if (o.color !== undefined) {
        if (!this.mesh.instanceColor) { this.mesh.setColorAt(0, this._color.set(1, 1, 1)); this.mesh.instanceColor.array.fill(1); }
        this.mesh.setColorAt(i, color(o.color));
        this.mesh.instanceColor.needsUpdate = true;
      }
      this.stage.invalidate();
      return this;
    }
    add(p, o) {
      if (this.count === this.capacity) this._room(this.capacity * 2);
      const i = this.count++;
      this.move(i, p, o);
      if (this._all) this.progress = this.count;
      this.mesh.count = Math.min(this.count, Math.ceil(this.progress));
      return i;
    }
    setProgress(n) {
      n = clamp(n, 0, this.count);
      this._all = false; this.progress = n;
      const shown = Math.min(this.count, Math.ceil(n));
      if (shown !== this.mesh.count) { this.mesh.count = shown; this.stage.invalidate(); }
      return this;
    }
    clear() { this.count = 0; this.mesh.count = 0; if (this._all) this.progress = 0; this.stage.invalidate(); return this; }
  }

  // ------------------------------------------------------------------ labels
  // A line of text that follows a point of the scene. It is HTML, so it is sharp and set in the
  // fonts of the site.
  //   leader   [dx, dy] in pixels from the point to the text (y points down): a thin line with a
  //            dot at the point. true stands for [34, -26]. Without it the text sits above the point.
  //   mono     true for the monospaced face (numbers, readouts)
  //   minWidth the label is shown only when the canvas is at least this many CSS pixels wide
  //            (leave the less important labels out on a phone)
  // set(text), moveTo([x, y, z]), show(true or false), remove().
  class Label {
    constructor(stage, point, text, o) {
      this.stage = stage;
      this.point = v3(point).clone();
      this.leader = o.leader === true ? [34, -26] : o.leader || null;
      this.minWidth = o.minWidth || 0;   // shown only when the canvas is at least this wide (CSS pixels)
      this.visible = true;
      this.w = 0; this.h = 0;            // the size of the text, measured when it changes
      this.node = el("div", "s3d-label" + (o.mono ? " mono" : ""), stage.over);
      this.node.style.display = "none"; // until the first frame has placed it
      this.set(text);
    }
    _again() { this.stage._look(); return this; }
    set(text) {
      if (text && text.nodeType) { this.node.textContent = ""; this.node.appendChild(text); }
      else if (this.node.textContent !== String(text)) this.node.textContent = String(text);
      else return this;
      this.w = 0;
      return this._again();
    }
    moveTo(p) { this.point.copy(v3(p)); return this._again(); }
    show(on) { this.visible = on !== false; return this._again(); }
    remove() { this.stage.remove(this); }
  }

  // ------------------------------------------------------------------ isosurface
  // The surface on which a field has a given value, as a smooth shaded solid: marching cubes.
  // For a print simulator: the field is the dose, the value is the threshold, and the solid is
  // what hardens (everything where the dose is ABOVE the threshold).
  //
  //   field    a Float32Array of nx * ny * nz values, x running fastest:
  //            field[x + nx * (y + ny * z)]
  //   dims     [nx, ny, nz]
  //   iso      the value of the surface
  //   bounds   [[x0, y0, z0], [x1, y1, z1]]: where the first and the last sample are
  //   options  material ("polymer"); closed (true): where the solid reaches the edge of the
  //            field it gets a flat lid, so it never looks hollow
  // update(field, iso) computes it again (pass null for the field to keep it);
  // setThreshold(iso) is update(null, iso). 96 x 96 x 96 takes a few milliseconds.
  const CORNER = [[0, 0, 0], [1, 0, 0], [1, 1, 0], [0, 1, 0], [0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]];
  const EDGE_A = [0, 1, 2, 3, 4, 5, 6, 7, 0, 1, 2, 3], EDGE_B = [1, 2, 3, 0, 5, 6, 7, 4, 4, 5, 6, 7];
  const OUTSIDE = -1e30, IS_OUTSIDE = -1e29; // the value around the field, and the test for it
  class Isosurface {
    constructor(stage, field, dims, iso, bounds, o) {
      this.stage = stage;
      this.dims = dims; this.bounds = bounds; this.iso = iso;
      this.closed = o.closed !== false;
      this.material = stage.material(o.material || "polymer");
      this.geometry = new T.BufferGeometry();
      const lo = v3(bounds[0]), hi = v3(bounds[1]);
      this.geometry.boundingSphere = new T.Sphere(lo.clone().add(hi).multiplyScalar(0.5), lo.distanceTo(hi) / 2);
      this.object = new T.Mesh(this.geometry, this.material);
      this.object.castShadow = o.castShadow !== false;
      this.object.receiveShadow = o.receiveShadow !== false;
      this.position = new Float32Array(0); this.normal = new Float32Array(0);
      this.triangles = 0;
      // the field with one more layer of "far below any threshold" around it: that closes the solid
      const X = dims[0] + 2, Y = dims[1] + 2, Z = dims[2] + 2;
      this.padded = new Float32Array(X * Y * Z).fill(OUTSIDE);
      this.update(field, iso);
    }
    setThreshold(iso) { return this.update(null, iso); }
    update(field, iso) {
      if (iso !== undefined && iso !== null) this.iso = iso;
      const nx = this.dims[0], ny = this.dims[1], nz = this.dims[2], X = nx + 2, Y = ny + 2, XY = X * Y, f = this.padded;
      if (field) {
        for (let k = 0; k < nz; k++) for (let j = 0; j < ny; j++) {
          const from = nx * (j + ny * k);
          f.set(field.subarray(from, from + nx), 1 + X * (j + 1) + XY * (k + 1));
        }
      }
      const count = this._march();
      const g = this.geometry;
      if (!g.attributes.position || g.attributes.position.array !== this.position) {
        g.dispose(); // the arrays grew: new buffers on the graphics card
        g.setAttribute("position", new T.BufferAttribute(this.position, 3));
        g.setAttribute("normal", new T.BufferAttribute(this.normal, 3));
      } else {
        ["position", "normal"].forEach(function (name) {
          const a = g.attributes[name];
          a.clearUpdateRanges(); a.addUpdateRange(0, count * 3); // send only what is used
          a.needsUpdate = true;
        });
      }
      g.setDrawRange(0, count);
      this.triangles = count / 3;
      this.stage.invalidate();
      return this;
    }
    // Marching cubes after Lorensen and Cline (1987), with the tables as Paul Bourke published
    // them. Returns the number of vertices written to this.position and this.normal.
    _march() {
      const edgeTable = T.edgeTable, triTable = T.triTable;
      const nx = this.dims[0], ny = this.dims[1], nz = this.dims[2], X = nx + 2, Y = ny + 2, Z = nz + 2, XY = X * Y;
      const f = this.padded, iso = this.iso, lo = this.bounds[0], hi = this.bounds[1];
      const dx = (hi[0] - lo[0]) / Math.max(1, nx - 1), dy = (hi[1] - lo[1]) / Math.max(1, ny - 1), dz = (hi[2] - lo[2]) / Math.max(1, nz - 1);
      const offset = CORNER.map(function (c) { return c[0] + c[1] * X + c[2] * XY; });
      const from = this.closed ? 0 : 1, lastX = this.closed ? X - 1 : X - 2, lastY = this.closed ? Y - 1 : Y - 2, lastZ = this.closed ? Z - 1 : Z - 2;
      // the 12 possible vertices of one cube: place, normal, and on which lid it lies (0: none)
      const px = new Float64Array(12), py = new Float64Array(12), pz = new Float64Array(12);
      const qx = new Float64Array(12), qy = new Float64Array(12), qz = new Float64Array(12), lid = new Int8Array(12);
      const grad = [0, 0, 0];
      // the slope of the field at a sample, from its two neighbours (from one, at the edge of the field)
      const slope = function (p, step) {
        const a = f[p - step], b = f[p + step], c = f[p];
        if (a < IS_OUTSIDE) return b < IS_OUTSIDE ? 0 : (b - c) * 2;
        return b < IS_OUTSIDE ? (c - a) * 2 : b - a;
      };
      const gradient = function (p) { grad[0] = slope(p, 1) / dx; grad[1] = slope(p, X) / dy; grad[2] = slope(p, XY) / dz; };
      let pos = this.position, nor = this.normal, n = 0;
      for (let k = from; k < lastZ; k++) {
        for (let j = from; j < lastY; j++) {
          let cube = -1;
          for (let i = from; i < lastX; i++) {
            const p = i + j * X + k * XY;
            // which corners are outside the solid: one bit each. The left four are the right
            // four of the cube before.
            if (cube < 0) cube = (f[p] < iso ? 1 : 0) | (f[p + X] < iso ? 8 : 0) | (f[p + XY] < iso ? 16 : 0) | (f[p + X + XY] < iso ? 128 : 0);
            else cube = ((cube >> 1) & 1) | ((cube << 1) & 8) | ((cube >> 1) & 16) | ((cube << 1) & 128);
            cube |= (f[p + 1] < iso ? 2 : 0) | (f[p + 1 + X] < iso ? 4 : 0) | (f[p + 1 + XY] < iso ? 32 : 0) | (f[p + 1 + X + XY] < iso ? 64 : 0);
            const edges = edgeTable[cube];
            if (!edges) continue;
            for (let e = 0; e < 12; e++) {
              if (!(edges & (1 << e))) continue;
              const ca = CORNER[EDGE_A[e]], cb = CORNER[EDGE_B[e]], pa = p + offset[EDGE_A[e]], pb = p + offset[EDGE_B[e]];
              const va = f[pa], vb = f[pb];
              let t, gx, gy, gz;
              if (va < IS_OUTSIDE || vb < IS_OUTSIDE) {
                // an edge that leaves the field: the surface is cut off at the last sample
                t = va < IS_OUTSIDE ? 1 : 0;
                gradient(t ? pb : pa);
                gx = grad[0]; gy = grad[1]; gz = grad[2];
                const axis = e >= 8 ? 2 : e % 2, high = (t ? ca : cb)[axis] === 1; // the outside sample is the higher one
                lid[e] = 1 + axis * 2 + (high ? 1 : 0);
              } else {
                t = (iso - va) / (vb - va);
                gradient(pa); gx = grad[0]; gy = grad[1]; gz = grad[2];
                gradient(pb); gx += (grad[0] - gx) * t; gy += (grad[1] - gy) * t; gz += (grad[2] - gz) * t;
                lid[e] = 0;
              }
              px[e] = lo[0] + (i - 1 + ca[0] + (cb[0] - ca[0]) * t) * dx;
              py[e] = lo[1] + (j - 1 + ca[1] + (cb[1] - ca[1]) * t) * dy;
              pz[e] = lo[2] + (k - 1 + ca[2] + (cb[2] - ca[2]) * t) * dz;
              const len = Math.hypot(gx, gy, gz) || 1;
              qx[e] = -gx / len; qy[e] = -gy / len; qz[e] = -gz / len; // the normal points down the slope: out of the solid
            }
            for (let t = cube * 16; triTable[t] >= 0; t += 3) {
              if (n * 3 + 9 > pos.length) { // out of room: double it
                const size = Math.max(3 * 4096, pos.length * 2), p2 = new Float32Array(size), n2 = new Float32Array(size);
                p2.set(pos); n2.set(nor); pos = this.position = p2; nor = this.normal = n2;
              }
              const a = triTable[t], b = triTable[t + 1], c = triTable[t + 2]; // in this order the front faces out of the solid
              const flat = lid[a] && lid[a] === lid[b] && lid[a] === lid[c] ? lid[a] : 0; // a triangle of a lid
              for (let v = 0; v < 3; v++) {
                const e = v === 0 ? a : v === 1 ? b : c, o = n * 3;
                pos[o] = px[e]; pos[o + 1] = py[e]; pos[o + 2] = pz[e];
                if (flat) { const axis = (flat - 1) >> 1, sign = (flat - 1) & 1 ? 1 : -1; nor[o] = axis === 0 ? sign : 0; nor[o + 1] = axis === 1 ? sign : 0; nor[o + 2] = axis === 2 ? sign : 0; }
                else { nor[o] = qx[e]; nor[o + 1] = qy[e]; nor[o + 2] = qz[e]; }
                n++;
              }
            }
          }
        }
      }
      return n;
    }
  }

  // Everything of the kit can be hidden and shown again: item.show(false), item.show(true).
  [Substrate, Lines, Spheres, Isosurface].forEach(function (Kind) {
    Kind.prototype.show = function (on) { this.object.visible = on !== false; this.stage.invalidate(); return this; };
  });

  // ------------------------------------------------------------------ without WebGL
  // An object that accepts everything and does nothing: any property is itself, any call
  // returns itself, and as a number it is 0. A page written for the real stage runs through
  // with it, whatever it calls.
  function blackHole() {
    const hole = new Proxy(function () {}, {
      get(target, key) {
        if (key === "then") return undefined;            // it is not a promise
        if (key === Symbol.toPrimitive) return function (hint) { return hint === "string" ? "" : 0; };
        if (key === Symbol.iterator) return function* () {};
        if (key === "prototype") return target.prototype;
        return hole;
      },
      set() { return true; },
      apply() { return hole; },
      construct() { return hole; },
    });
    return hole;
  }
  const KIT = ["substrate", "resist", "laser", "lines", "spheres", "isosurface", "label", "mesh", "material"];
  // The stage for a browser without WebGL (or when the 3D engine could not start): the same
  // methods, none of which does anything, and a short notice in place of the picture.
  function stub(canvas, why, options) {
    options = options || {};
    const hole = blackHole();
    const text = why === "webgl"
      ? "This picture is drawn in 3D with WebGL, which this browser has switched off or does not have."
      : "The 3D picture could not be started in this browser.";
    let wrap = null, observer = null;
    const ctx = canvas.getContext("2d");
    let shaped = false;
    if (!canvas.style.height && !canvas.style.aspectRatio) { canvas.style.aspectRatio = (+canvas.getAttribute("width") || 2) + " / " + (+canvas.getAttribute("height") || 1); shaped = true; }
    const draw = function () {
      const ratio = Math.min(window.devicePixelRatio || 1, 2), w = canvas.clientWidth, h = canvas.clientHeight || w / 2;
      if (!ctx || w < 2) return;
      canvas.width = Math.round(w * ratio); canvas.height = Math.round(h * ratio);
      ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
      ctx.font = "500 15px 'Instrument Sans', system-ui, -apple-system, 'Segoe UI', sans-serif";
      ctx.textAlign = "center"; ctx.textBaseline = "middle";
      // break the sentence into lines that fit
      const words = text.split(" "), lines = [""], room = Math.min(w - 48, 460);
      words.forEach(function (word) {
        const longer = lines[lines.length - 1] ? lines[lines.length - 1] + " " + word : word;
        if (ctx.measureText(longer).width > room && lines[lines.length - 1]) lines.push(word); else lines[lines.length - 1] = longer;
      });
      const top = h / 2 - (lines.length - 1) * 11 + 10;
      ctx.strokeStyle = LOOK.mute; ctx.globalAlpha = 0.7; ctx.lineWidth = 1.5; // a small cube: "3D"
      const cx = w / 2, cy = top - 46, s = 11;
      ctx.beginPath();
      ctx.moveTo(cx, cy - s); ctx.lineTo(cx + s, cy - s / 2); ctx.lineTo(cx + s, cy + s / 2); ctx.lineTo(cx, cy + s); ctx.lineTo(cx - s, cy + s / 2); ctx.lineTo(cx - s, cy - s / 2); ctx.closePath();
      ctx.moveTo(cx - s, cy - s / 2); ctx.lineTo(cx, cy); ctx.lineTo(cx + s, cy - s / 2); ctx.moveTo(cx, cy); ctx.lineTo(cx, cy + s);
      ctx.stroke();
      ctx.globalAlpha = 1; ctx.fillStyle = LOOK.mute;
      lines.forEach(function (line, i) { ctx.fillText(line, w / 2, top + i * 22); });
    };
    if (ctx) {
      draw();
      if ("ResizeObserver" in window) { observer = new ResizeObserver(draw); observer.observe(canvas); }
      if (document.fonts && document.fonts.ready) document.fonts.ready.then(draw);
    } else { // the canvas is taken (a 3D context was begun): say it in HTML over it
      const dom = mount(canvas);
      wrap = dom.wrap;
      dom.over.remove();
      el("div", "s3d-notice", wrap).textContent = text;
    }
    // the name of the picture: what the page says it shows, and that it cannot be drawn
    const kept = { role: canvas.getAttribute("role"), label: canvas.getAttribute("aria-label") };
    const name = function (said) {
      said = (said || kept.label || "").trim();
      canvas.setAttribute("role", "img");
      canvas.setAttribute("aria-label", said ? said + (/[.!?]$/.test(said) ? " " : ". ") + text : text);
    };
    name(options.label);
    const button = (canvas.closest(".animation") || document).querySelector("[data-play]");
    if (button) { button.textContent = "Play"; button.dataset.state = "paused"; button.disabled = true; }

    // The properties ENGINE.md names are all there: `over` is a <div> that is in no page (what
    // a module appends to it is never shown), `wrap` is null, lengths are 0.
    const view = function () { return { azimuth: pick(options.azimuth, 30), elevation: pick(options.elevation, 22), zoom: pick(options.zoom, 1), target: (options.target || [0, 0, 0]).slice() }; };
    const stage = { canvas: canvas, webgl: false, THREE: hole, scene: hole, camera: hole, renderer: hole, time: 0, playing: false,
      units: pick(options.units, "µm"), unitScale: pick(options.unitScale, 1), options: options,
      over: document.createElement("div"), wrap: null, pxPerUnit: 0, view: view(), home: view(), goal: view(),
      look: { bloom: 0, threshold: 0, exposure: 1 }, orbit: null, autoRotate: 0, fov: pick(options.fov, 24), radius: 0 };
    Object.getOwnPropertyNames(Stage.prototype).forEach(function (name) {
      if (name === "constructor" || name[0] === "_") return;
      stage[name] = KIT.indexOf(name) >= 0 ? function () { return hole; } : function () { return stage; };
    });
    stage.project = function () { return { x: 0, y: 0, depth: 0, visible: false }; };
    stage.describe = function (said) { name(said); return stage; };
    stage.dispose = function () {
      if (observer) observer.disconnect();
      if (wrap) unmount(canvas, wrap);
      if (shaped) canvas.style.aspectRatio = "";
      unnameCanvas(canvas, kept);
      return stage;
    };
    return stage;
  }

  // ------------------------------------------------------------------ Stage3D
  window.Stage3D = {
    // Stage3D.create(canvas, options) -> a promise of a stage. options (all optional):
    //   size         what must fit in the picture, around the target: a number (a ball of
    //                this diameter), [d, h] (an upright cylinder: a disc and what stands
    //                on it) or [x, y, z] (a box)                                     (10)
    //   target       the point the camera looks at                                   ([0, 0, 0])
    //   azimuth      degrees; 0 looks along +y, larger walks around anticlockwise    (30)
    //   elevation    degrees above the horizon                                       (22)
    //   zoom         1 fits `size`; 2 is twice as close                              (1)
    //   orbit        true, false, or { minElevation, maxElevation, minZoom, maxZoom,
    //                wheel: "active" | "always" | "ctrl" }                           (true)
    //   autoRotate   degrees per second while playing (true: 6)                      (0)
    //   projection   "perspective" or "orthographic"; fov in degrees                 (perspective, 24)
    //   units        the unit of length of the scene, for the scale bar             ("µm")
    //   unitScale    how many units one length unit of the scene is                  (1)
    //   scaleBar     false to hide it                                                (true)
    //   light        { azimuth, elevation, intensity, shadow } of the key light
    //   shadows      false for none; shadowSize: the width of the region with shadows
    //   bloom        the strength of the glow (0 for none); bloomThreshold: how many
    //                times brighter than white something must be to glow            (0.8, 4)
    //   exposure     overall brightness; ambient: the strength of the soft light     (1, 1)
    //   paused       true to start paused; still: the time shown when the visitor
    //                asked for reduced motion (the stage then starts paused)         (false, 0)
    //   intro        false: the camera does not glide in when the picture first appears (true)
    //   fill         false: do not come nearer than `size` asks for, see _filled      (true)
    //   crevices     false: no shade in crevices;  quality: "high": never simplify, see _pace
    //   maxPixels    the most device pixels the picture may have                     (1.6 million)
    //   label        what the picture shows, in a sentence, for readers who do not see
    //                it: the aria-label of the canvas (see stage.describe)           ("3D picture.")
    create(canvas, options) {
      if (typeof canvas === "string") canvas = document.getElementById(canvas) || document.querySelector(canvas);
      options = options || {};
      readTokens();
      if (!hasWebGL()) return Promise.resolve(stub(canvas, "webgl", options));
      // a canvas whose stage was disposed gave its WebGL context back: ask for it again first
      return Promise.all([loadThree(), takeBack(canvas)]).then(function (got) {
        T = got[0];
        if (!got[1]) {
          console.warn("Stage3D: the canvas did not get its WebGL context back, showing a notice instead.");
          return stub(canvas, "failed", options);
        }
        try { return new Stage(canvas, options); }
        catch (e) {
          if (canvas.parentNode && canvas.parentNode.classList.contains("s3d")) unmount(canvas, canvas.parentNode);
          console.warn("Stage3D: the stage could not be built, showing a notice instead.", e);
          return stub(canvas, "failed", options);
        }
      }, function (e) {
        console.warn("Stage3D: " + e.message);
        return stub(canvas, "failed", options);
      });
    },
    materials: materials,   // polymer, latent, glass, resist, gold, silver, silicon
    look: LOOK,             // the colours
    coneAngle: coneAngle,   // (na, n) -> half angle in degrees
    voxelSize: voxelSize,   // ({ na, n, wavelength }) -> [width, height] of the two-photon focus
    supported: hasWebGL,    // () -> is there WebGL at all?
    // three.js itself, for geometry of your own, once a stage exists: new Stage3D.THREE.TubeGeometry(...)
    get THREE() { return T || (hasWebGL() ? null : blackHole()); },
    shade: shade,           // the translucency of polymer, for the onBeforeCompile of a material of your own
    quality: "auto",        // "high": never simplify the picture on a slow computer (for making pictures of a page)
    version: "1.0",
  };
})();
