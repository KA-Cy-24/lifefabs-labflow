/* Load the bundled Python model in the same Pyodide release as the AST inspector. */
const base = 'https://cdn.jsdelivr.net/pyodide/v0.27.7/full/';
let runtime;
async function start() {
  importScripts(base + 'pyodide.js');
  const py = await loadPyodide({indexURL: base});
  for (const path of ['simulations/__init__.py', 'simulations/models/__init__.py', 'simulations/models/detectr_models.py', 'simulations/detectr.py']) {
    const response = await fetch('../' + path);
    if (!response.ok) throw Error('Missing bundled Python file: ' + path);
    const dir = '/home/pyodide/' + path.slice(0, path.lastIndexOf('/'));
    py.FS.mkdirTree(dir);
    py.FS.writeFile('/home/pyodide/' + path, await response.text());
  }
  py.runPython('import sys, json\nsys.path.insert(0, "/home/pyodide")\nfrom simulations.detectr import simulate, validate_parameters, DEFAULT_PARAMETERS');
  return py;
}
self.onmessage = async ({data}) => {
  try {
    const py = await (runtime ||= start());
    py.globals.set('lf_payload', JSON.stringify(data.payload || {}));
    const result = py.runPython(data.kind === 'init' ? 'json.dumps(DEFAULT_PARAMETERS)' : data.kind === 'validate' ? 'json.dumps(validate_parameters(json.loads(lf_payload)))' : 'json.dumps(simulate(json.loads(lf_payload)), allow_nan=False)');
    self.postMessage({id: data.id, result: JSON.parse(result)});
  } catch (error) { self.postMessage({id: data.id, error: String(error.message || error)}); }
};
