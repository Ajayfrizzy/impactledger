import { build } from '../static/hello-world/node_modules/vite/dist/node/index.js';
import { writeFile } from 'node:fs/promises';
const root = new URL('../static/hello-world/', import.meta.url).pathname;
const chunks = [];
await build({
  root,
  build: { write: false },
  plugins: [
    {
      name: 'local-release-composition-evidence',
      generateBundle(_options, bundle) {
        for (const item of Object.values(bundle))
          if (item.type === 'chunk')
            chunks.push({
              file: item.fileName,
              entry: item.isEntry,
              imports: item.imports,
              dynamicImports: item.dynamicImports,
              moduleCount: Object.keys(item.modules).length,
              largestTransformedModules: Object.entries(item.modules)
                .map(([id, m]) => ({
                  module: id
                    .replace(root, 'static/hello-world/')
                    .replace(/^.*\/node_modules\//, 'node_modules/'),
                  transformedBytes: m.renderedLength,
                }))
                .sort((a, b) => b.transformedBytes - a.transformedBytes)
                .slice(0, 25),
            });
      },
    },
  ],
});
await writeFile(
  new URL('../docs/archive/reports/evidence/R-G03A/bundle-composition.json', import.meta.url),
  JSON.stringify(
    {
      scope:
        'Local write:false production transform;transformed module sizes are not minified bytes,network transfer,parse time or embedded performance',
      chunks,
    },
    null,
    2,
  ) + '\n',
);
