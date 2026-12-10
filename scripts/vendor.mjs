import {mkdir,copyFile} from 'node:fs/promises';
await mkdir('dist/vendor',{recursive:true});
for (const [src,dst] of [['pdf-lib/dist/pdf-lib.min.js','pdf-lib.min.js'],['pdfjs-dist/build/pdf.mjs','pdf.mjs'],['pdfjs-dist/build/pdf.worker.mjs','pdf.worker.mjs'],['fflate/esm/browser.js','fflate.js'],['pdf-lib/LICENSE.md','pdf-lib-LICENSE.md'],['pdfjs-dist/LICENSE','pdfjs-LICENSE'],['fflate/LICENSE','fflate-LICENSE'],['mediabunny/dist/bundles/mediabunny.min.mjs','mediabunny.min.mjs'],['mediabunny/LICENSE','mediabunny-LICENSE'],['svgo/dist/svgo.browser.js','svgo.browser.js'],['svgo/LICENSE','svgo-LICENSE'],['@noble/ed25519/index.js','ed25519.js'],['@noble/ed25519/LICENSE','ed25519-LICENSE'],['@cantoo/pdf-lib/dist/pdf-lib.esm.min.js','pdf-lib-crypt.esm.min.js'],['@cantoo/pdf-lib/LICENSE.md','pdf-lib-crypt-LICENSE.md'],['mammoth/mammoth.browser.min.js','mammoth.browser.js'],['mammoth/LICENSE','mammoth-LICENSE']]) await copyFile('node_modules/'+src,'dist/vendor/'+dst);

// The colouriser: ONNX Runtime (wasm build) and the DDColor int8 model.
// Not committed, fetched here so a fresh clone can rebuild dist/ the same way.
import {writeFile,readFile} from 'node:fs/promises';
import {createHash} from 'node:crypto';
const ORT='https://unpkg.com/onnxruntime-web@1.31.1/dist/';
const MODEL='https://huggingface.co/momoapps/optimix-models/resolve/main/ddcolor-paper-tiny-int8.onnx';
const MODEL_SHA256='29f3a5f5f794959faebaf034a142c34712833623f9ce672f6ef8f0a8ae8e5f5a';
await mkdir('dist/vendor/colour',{recursive:true});
for (const f of ['ort.wasm.min.mjs','ort-wasm-simd-threaded.mjs','ort-wasm-simd-threaded.wasm']) {
  const r=await fetch(ORT+f);
  if(!r.ok) throw new Error('could not fetch '+f+' ('+r.status+')');
  await writeFile('dist/vendor/colour/'+(f==='ort.wasm.min.mjs'?'ort.mjs':f), Buffer.from(await r.arrayBuffer()));
}
let haveModel=false;
try { haveModel=(await readFile('dist/vendor/colour/ddcolor-int8.onnx')).length>1000; } catch {}
if(!haveModel){
  const r=await fetch(MODEL);
  if(!r.ok) throw new Error('could not fetch the colour model ('+r.status+')');
  const b=Buffer.from(await r.arrayBuffer());
  const got=createHash('sha256').update(b).digest('hex');
  if(got!==MODEL_SHA256) throw new Error('the colour model does not match the expected file: '+got);
  await writeFile('dist/vendor/colour/ddcolor-int8.onnx', b);
}
