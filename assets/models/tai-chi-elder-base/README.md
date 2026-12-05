# Tai chi elder

https://polyfork.dev/asset/tai-chi-elder-base

A parametric low-poly model for three.js. One import, no loader, no textures,
one draw call. `createAsset()` returns a ready `THREE.Group`.

## What is in this folder

| file | what it is |
| --- | --- |
| `index.html` | a complete working page: **double-click it** |
| `tai-chi-elder-base.mjs` | the model as an ES module, with every option below |
| `tai-chi-elder-base.glb` | the same model baked, for Unity, Godot, Blender and glTF loaders |
| `LICENSE.txt` | the terms, file by file: which licence each file is under |

## Run it

Double-click `index.html`. It needs an internet connection the first time,
because three.js is pulled from unpkg.com.

It carries its own copy of the model code so that it works from a `file://`
URL, where browsers refuse to load ES modules. If you would rather edit
`tai-chi-elder-base.mjs` and see the page pick up your changes, serve the folder
and it will import the file instead of the copy:

```
python3 -m http.server     # then open http://localhost:8000
```

## Use it in your own scene

```js
import { createAsset } from './tai-chi-elder-base.mjs';
scene.add(createAsset());
```

The bare `three` specifiers resolve through any bundler (Vite, webpack, esbuild),
or through an importmap in your page:

```html
<script type="importmap">
{ "imports": { "three": "https://unpkg.com/three@0.180.0/build/three.module.js",
               "three/addons/": "https://unpkg.com/three@0.180.0/examples/jsm/" } }
</script>
```

Prefer the GLB? `new GLTFLoader().load('tai-chi-elder-base.glb', g => scene.add(g.scene))`.
The module is the smaller and more flexible of the two: it carries the options
below, the GLB is one frozen configuration of them.

## Options

```js
createAsset({
  skin: '#e0b89e',
  lip: '#b07264',
  eye: '#3a2619',
  eyeWhite: '#e9e2d6',
  hair: 1,
  jacket: '#f4f0de',
  frog: '#e4dbc0',
  trousers: '#3b3c3e',
  slipper: '#262628',
  sole: '#d6c2a6',
  height: 1.65,
  build: 0.5,
  headSize: 1,
  stoop: 0.5,
  cuff: 1,
});
```

| option | type | default | accepts | what it does |
| --- | --- | --- | --- | --- |
| `skin` | color | `'#e0b89e'` | any hex or `THREE.Color` | albedo of the skin zone |
| `lip` | color | `'#b07264'` | any hex or `THREE.Color` | albedo of the lip zone |
| `eye` | color | `'#3a2619'` | any hex or `THREE.Color` | albedo of the eye zone |
| `eyeWhite` | color | `'#e9e2d6'` | any hex or `THREE.Color` | albedo of the eyeWhite zone |
| `hair` | range | `1` | `0.5` to `1.4` | thickness of the white hair band, brows and moustache |
| `jacket` | color | `'#f4f0de'` | any hex or `THREE.Color` | albedo of the jacket zone |
| `frog` | color | `'#e4dbc0'` | any hex or `THREE.Color` | albedo of the frog zone |
| `trousers` | color | `'#3b3c3e'` | any hex or `THREE.Color` | albedo of the trousers zone |
| `slipper` | color | `'#262628'` | any hex or `THREE.Color` | albedo of the slipper zone |
| `sole` | color | `'#d6c2a6'` | any hex or `THREE.Color` | albedo of the sole zone |
| `height` | range | `1.65` | `1.5` to `1.8` |  |
| `build` | range | `0.5` | `0` to `1` | girth of the body and the loose jacket over it |
| `headSize` | range | `1` | `0.92` to `1.08` |  |
| `stoop` | range | `0.5` | `0` to `1` | how far forward the elder carries his head and upper back |
| `cuff` | range | `1` | `0.6` to `1.4` | depth of the rolled trouser cuff |

## Specs

2,892 triangles, 1 material, 0.79 × 1.65 × 0.35 m, real-world scale.

## Animating this character

It is a **skinned humanoid**: 22 bones, Mixamo names (`Hips`, `Spine`, `Spine1`,
`Spine2`, `Neck`, `Head`, `Left`/`RightShoulder`, `Arm`, `ForeArm`, `Hand`,
`Left`/`RightUpLeg`, `Leg`, `Foot`, `ToeBase`), rigidly bound one bone per vertex
so the flat-shaded facets stay crisp. Rest pose is a T-pose with identity local
rotations, facing +Z, feet at y=0.

The GLB carries 3 clip(s): `gltf.animations`.

## Building this with an AI agent?

Point it at https://polyfork.dev/prompt.txt: the whole catalogue as working
instructions, no key needed to browse. There is an MCP server too, at https://polyfork.dev/mcp.

## License

```
Licence

THE MESH FILES (.glb, .fbx, .usdz, .usda, .obj, .mtl) are yours under
either licence, your choice:

1. CC BY 4.0, https://creativecommons.org/licenses/by/4.0/
   Use, share, modify, re-upload and sell them, commercially too, as long as you
   credit Polyfork and say if you changed them. The credit line:
   Tai chi elder by Polyfork (https://polyfork.dev/asset/tai-chi-elder-base), CC BY 4.0

2. The Polyfork licence, below: no credit needed, but no redistributing the files.

EVERYTHING ELSE here, the ES modules (.mjs) above all, is under the
Polyfork licence only. CC BY does not cover it.

The Polyfork licence

Use these files in personal and commercial projects: games, apps, websites, client
work, products you sell. Modify freely. No attribution required. Do not resell or
redistribute the files themselves as assets, or use them to build or train a
COMMERCIAL 3D asset generator: a model, service or pipeline that produces 3D assets
and that you sell or offer to others. Personal experiments, research and learning
are fine. Breaking these terms can end your licence and your access, without a
refund.

Full terms: https://polyfork.dev/licensing
```
