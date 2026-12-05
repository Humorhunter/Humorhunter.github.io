# Station Bench

https://polyfork.dev/asset/station-bench-5f56b4

A parametric low-poly model for three.js. One import, no loader, no textures,
one draw call. `createAsset()` returns a ready `THREE.Group`.

## What is in this folder

| file | what it is |
| --- | --- |
| `index.html` | a complete working page: **double-click it** |
| `station-bench-5f56b4.mjs` | the model as an ES module, with every option below |
| `station-bench-5f56b4.glb` | the same model baked, for Unity, Godot, Blender and glTF loaders |
| `LICENSE.txt` | the terms, file by file: which licence each file is under |

## Run it

Double-click `index.html`. It needs an internet connection the first time,
because three.js is pulled from unpkg.com.

It carries its own copy of the model code so that it works from a `file://`
URL, where browsers refuse to load ES modules. If you would rather edit
`station-bench-5f56b4.mjs` and see the page pick up your changes, serve the folder
and it will import the file instead of the copy:

```
python3 -m http.server     # then open http://localhost:8000
```

## Use it in your own scene

```js
import { createAsset } from './station-bench-5f56b4.mjs';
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

Prefer the GLB? `new GLTFLoader().load('station-bench-5f56b4.glb', g => scene.add(g.scene))`.
The module is the smaller and more flexible of the two: it carries the options
below, the GLB is one frozen configuration of them.

## Options

```js
createAsset({
  colorway: 'brown-cream',
  length: 1.5,
  back: 'name-board',
  wear: 0.3,
  iron: '#ede9e0',
  timber: '#af8361',
  cream: '#dfddd8',
  field: '#f2f2ec',
  bare: '#968d84',
  chip: '#7c766b',
});
```

| option | type | default | accepts | what it does |
| --- | --- | --- | --- | --- |
| `colorway` | choice | `'brown-cream'` | `'brown-cream'`, `'green-cream'`, `'chocolate'`, `'teak'` | Curated station paint. brown-cream (the reference): cream-painted castings and brace, mid red-brown board, rail and slats, a pale cream name panel with a sandy lining. green-cream: cream castings under olive-green timber with the same panel. chocolate: near-black castings under dark chocolate timber with an off-white panel. teak: charcoal castings under orange varnished teak with a pale panel. The weathered grey and bare iron that wear exposes are the same in all four. |
| `length` | range | `1.5` | `1.2` to `2.4` | Overall length in metres along X, end to end. REBUILT, not scaled: the slats, rail, board and its sunken panel lengthen while every section stays the size it is (the 45 mm castings, the slat and board sections, the 110 mm board end frames, the brace) and the two castings simply move apart; height, depth, seat height and the triangle count never change. 1.2 is a short two-seater for a halt, 1.5 the reference bench, 2.0 to 2.4 long platform benches. The decal panel grows with it. |
| `back` | choice | `'name-board'` | `'name-board'`, `'slatted'` | What fills the back between the top rail and the back slats. name-board (the reference): one tall framed board set into the posts, its face a sunken cream name panel behind a bevelled lining (the decal slot). slatted: the board is replaced by three more slats of the back-slat section, so the back is a top rail over five slats, with no name panel and no decal slot. The castings, seat, rail and brace are identical in both. |
| `wear` | range | `0.3` | `0` to `1` | 0 freshly painted and new, 1 old and weathered: faded paint, dirt, rust and small chips; the object itself never changes. |
| `iron` | color | `'#ede9e0'` | any hex or `THREE.Color` | Albedo of the painted cast iron: both scroll-end castings and the centre brace and seat bearer. Cream in the reference. Keep it a clear value step away from Timber so the scrollwork reads against the slats. Wear above 0.3 dirties it. |
| `timber` | color | `'#af8361'` | any hex or `THREE.Color` | Albedo of the painted timber: the top rail, the name board's frame and edges, the two back slats and the six seat slats (and the extra slats of the slatted back). The largest area on the part. Wear above 0.3 fades the back and greys the seat slats toward Bare timber. |
| `cream` | color | `'#dfddd8'` | any hex or `THREE.Color` | Albedo of the cream lining: the bevel that steps down from the board's frame into the sunken name panel, all four sides, a greyer cream than the panel so the panel keeps its edge in shade. Absent on the slatted back. Wear above 0.3 dulls it. |
| `field` | color | `'#f2f2ec'` | any hex or `THREE.Color` | Albedo of the sunken name panel on the board face, 12 mm below the frame inside the lining: the ground a station-name decal is printed on. Wear never changes it and never chips it. Absent on the slatted back. |
| `bare` | color | `'#968d84'` | any hex or `THREE.Color` | Albedo of weathered grey wood: what wear chips the slats down to, and what the seat slats grey toward at high wear. Invisible at wear 0. |
| `chip` | color | `'#7c766b'` | any hex or `THREE.Color` | Albedo of the bare iron that wear chips out of the castings' paint, in flakes on the posts, legs and seat rails. Invisible at wear 0. |

## Specs

866 triangles, 1 material, 1.5 × 0.95 × 0.74 m, real-world scale.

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
   Station Bench by Polyfork (https://polyfork.dev/asset/station-bench-5f56b4), CC BY 4.0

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
