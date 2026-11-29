// Build: inline Three.js + shared + client code into one self-contained HTML; copy server-side files.
const fs = require('fs'), path = require('path'); const R = (p) => path.join(__dirname, '..', p);
const read = (p) => fs.readFileSync(R(p), 'utf8');
const js = ['node_modules/three/build/three.min.js', 'src/shared/data.js', 'src/shared/sim.js', 'src/client/audio.js', 'src/client/tex.js', 'src/client/models.js', 'src/client/world.js', 'src/client/net.js', 'src/client/game.js', 'src/client/ui.js'];
let html = read('src/client/index.html');
const css = read('src/client/style.css');
const scripts = js.map(f => `<script>/* ${path.basename(f)} */\n${read(f).replace(/<\/script/gi, '<\\/script')}\n</script>`).join('\n');
html = html.replace('/*CSS*/', () => css).replace('<!--JS-->', () => scripts);
fs.mkdirSync(R('release'), { recursive: true }); fs.writeFileSync(R('release/primal-shores.html'), html);
fs.mkdirSync(R('server/public'), { recursive: true }); fs.writeFileSync(R('server/public/index.html'), html);
fs.mkdirSync(R('server/shared'), { recursive: true }); for (const f of ['data.js', 'sim.js']) fs.copyFileSync(R('src/shared/' + f), R('server/shared/' + f));
console.log('built release/primal-shores.html', (html.length / 1024).toFixed(0) + ' KB');
