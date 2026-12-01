// Loads the game's classic scripts into a sandbox so the simulation can be tested in plain Node.
const vm = require('vm'), fs = require('fs'), path = require('path');
module.exports = function load(files) {
  const ctx = { console, Math, Date };
  ctx.globalThis = ctx;
  vm.createContext(ctx);
  for (const f of files || ['util', 'levels', 'sim']) {
    const file = path.resolve(__dirname, '../../docs/js', f + '.js');
    vm.runInContext(fs.readFileSync(file, 'utf8'), ctx, { filename: file });
  }
  return ctx.Dashman;
};
