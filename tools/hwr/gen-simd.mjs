// Writes src/hwr/simd.ts: the reader's two heavy loops (3x3 convolution, dense rows) as WebAssembly SIMD, ~3x faster
// than plain JavaScript on phones and boards. Run: node tools/hwr/gen-simd.mjs (needs the dev-only package wabt).
import { writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
const wabtInit = createRequire(import.meta.url)(process.env.WABT ?? 'wabt'); // WABT=<path to wabt> if not installed here

const L = [];
const w = (s) => L.push(s);
// conv(pad, c, h, W2, wts, bias, oc, out, rows): out[o][y][x] = relu(bias[o] + sum_i sum_k wts[o][i][k] * pad[i][y+ky][x+kx])
// pad: c × (h+2) × W2 floats; rows: scratch 4 × n4 floats; all pointers in bytes. w = W2 - 2.
w('(module (memory (export "mem") 1)');
w('(func (export "conv") (param $pad i32) (param $c i32) (param $h i32) (param $W2 i32) (param $wts i32) (param $bias i32) (param $oc i32) (param $out i32) (param $rows i32)');
w('(local $o0 i32) (local $i i32) (local $j i32) (local $n i32) (local $n4 i32) (local $wb i32) (local $pb i32) (local $q i32) (local $y i32) (local $x i32) (local $w i32) (local $rp i32) (local $v f32) (local $cs i32)');
for (let q = 0; q < 4; q++) for (let k = 0; k < 9; k++) w(`(local $w${q}_${k} v128)`);
for (let k = 0; k < 9; k++) w(`(local $p${k} v128)`);
w('(local $a v128)');
w('local.get $W2 i32.const 2 i32.sub local.set $w');
w('local.get $h local.get $W2 i32.mul i32.const 2 i32.sub local.set $n');
w('local.get $n i32.const 3 i32.add i32.const -4 i32.and local.set $n4');
w('local.get $h i32.const 2 i32.add local.get $W2 i32.mul i32.const 4 i32.mul local.set $cs'); // bytes per input channel
w('(block $bo (loop $lo');
w('  local.get $o0 local.get $oc i32.ge_s br_if $bo');
// rows[q][j] = bias[o0+q]
w('  i32.const 0 local.set $q (block $bq (loop $lq local.get $q i32.const 4 i32.ge_s br_if $bq');
w('    local.get $bias local.get $o0 local.get $q i32.add i32.const 4 i32.mul i32.add f32.load f32x4.splat local.set $a');
w('    local.get $rows local.get $q local.get $n4 i32.mul i32.const 4 i32.mul i32.add local.set $rp');
w('    i32.const 0 local.set $j (block $bj (loop $lj local.get $j local.get $n4 i32.ge_s br_if $bj');
w('      local.get $rp local.get $j i32.const 4 i32.mul i32.add local.get $a v128.store');
w('      local.get $j i32.const 4 i32.add local.set $j br $lj))');
w('    local.get $q i32.const 1 i32.add local.set $q br $lq))');
w('  i32.const 0 local.set $i');
w('  (block $bi (loop $li local.get $i local.get $c i32.ge_s br_if $bi');
for (let q = 0; q < 4; q++) {
  // weight base of channel o0+q, input i: ((o0+q)*c + i) * 9 floats
  w(`    local.get $o0 i32.const ${q} i32.add local.get $c i32.mul local.get $i i32.add i32.const 36 i32.mul local.get $wts i32.add local.set $wb`);
  for (let k = 0; k < 9; k++) w(`    local.get $wb f32.load offset=${k * 4} f32x4.splat local.set $w${q}_${k}`);
}
w('    local.get $pad local.get $i local.get $cs i32.mul i32.add local.set $pb');
w('    i32.const 0 local.set $j (block $bj2 (loop $lj2 local.get $j local.get $n4 i32.ge_s br_if $bj2');
for (let ky = 0; ky < 3; ky++) for (let kx = 0; kx < 3; kx++) {
  w(`      local.get $pb local.get $j local.get $W2 i32.const ${ky} i32.mul i32.add i32.const ${kx} i32.add i32.const 4 i32.mul i32.add v128.load local.set $p${ky * 3 + kx}`);
}
for (let q = 0; q < 4; q++) {
  w(`      local.get $rows local.get $n4 i32.const ${q * 4} i32.mul local.get $j i32.const 4 i32.mul i32.add i32.add local.set $rp`);
  w('      local.get $rp local.get $rp v128.load');
  for (let k = 0; k < 9; k++) w(`      local.get $w${q}_${k} local.get $p${k} f32x4.mul f32x4.add`);
  w('      v128.store');
}
w('      local.get $j i32.const 4 i32.add local.set $j br $lj2))');
w('    local.get $i i32.const 1 i32.add local.set $i br $li))');
// out[o0+q][y][x] = max(0, rows[q][y*W2+x])
w('  i32.const 0 local.set $q (block $bq3 (loop $lq3 local.get $q i32.const 4 i32.ge_s br_if $bq3');
w('    i32.const 0 local.set $y (block $by (loop $ly local.get $y local.get $h i32.ge_s br_if $by');
w('      i32.const 0 local.set $x (block $bx (loop $lx local.get $x local.get $w i32.ge_s br_if $bx');
w('        local.get $out local.get $o0 local.get $q i32.add local.get $h i32.mul local.get $y i32.add local.get $w i32.mul local.get $x i32.add i32.const 4 i32.mul i32.add');
w('        local.get $rows local.get $q local.get $n4 i32.mul local.get $y local.get $W2 i32.mul i32.add local.get $x i32.add i32.const 4 i32.mul i32.add f32.load');
w('        f32.const 0 f32.max f32.store');
w('        local.get $x i32.const 1 i32.add local.set $x br $lx))');
w('      local.get $y i32.const 1 i32.add local.set $y br $ly))');
w('    local.get $q i32.const 1 i32.add local.set $q br $lq3))');
w('  local.get $o0 i32.const 4 i32.add local.set $o0 br $lo))');
w(')');
// dense(x, n, wts, bias, nOut, out): out[r] = bias[r] + sum_c wts[r][c] x[c]   (n a multiple of 4)
w('(func (export "dense") (param $x i32) (param $n i32) (param $wts i32) (param $bias i32) (param $m i32) (param $out i32)');
w('(local $r i32) (local $c i32) (local $a v128) (local $rw i32)');
w('(block $br (loop $lr local.get $r local.get $m i32.ge_s br_if $br');
w('  v128.const i32x4 0 0 0 0 local.set $a');
w('  local.get $wts local.get $r local.get $n i32.mul i32.const 4 i32.mul i32.add local.set $rw');
w('  i32.const 0 local.set $c (block $bc (loop $lc local.get $c local.get $n i32.ge_s br_if $bc');
w('    local.get $a local.get $rw local.get $c i32.const 4 i32.mul i32.add v128.load local.get $x local.get $c i32.const 4 i32.mul i32.add v128.load f32x4.mul f32x4.add local.set $a');
w('    local.get $c i32.const 4 i32.add local.set $c br $lc))');
w('  local.get $out local.get $r i32.const 4 i32.mul i32.add');
w('  local.get $bias local.get $r i32.const 4 i32.mul i32.add f32.load');
w('  local.get $a f32x4.extract_lane 0 local.get $a f32x4.extract_lane 1 f32.add local.get $a f32x4.extract_lane 2 local.get $a f32x4.extract_lane 3 f32.add f32.add f32.add f32.store');
w('  local.get $r i32.const 1 i32.add local.set $r br $lr))');
w(')');
w(')');

const wabt = await wabtInit();
const mod = wabt.parseWat('simd.wat', L.join('\n'), { simd: true });
const { buffer } = mod.toBinary({});
const b64 = Buffer.from(buffer).toString('base64');
writeFileSync(new URL('../../src/hwr/simd.ts', import.meta.url), `// Made by tools/hwr/gen-simd.mjs (do not edit): the reader's convolution and dense loops as WebAssembly SIMD.
export const SIMD_WASM = '${b64}';
`);
console.log('simd.ts', buffer.length, 'bytes of wasm');
