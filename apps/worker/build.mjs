// Bundles the worker and the internal workspace packages (which ship TypeScript
// sources) into dist/main.js. Third-party packages stay external: the Docker
// image installs them next to the bundle (see ADR-023).
import { build } from 'esbuild';

/** @type {import('esbuild').Plugin} */
const externalizeDependencies = {
  name: 'externalize-dependencies',
  setup(builder) {
    builder.onResolve({ filter: /.*/ }, (args) => {
      if (args.kind === 'entry-point') return undefined;
      const bare = !args.path.startsWith('.') && !args.path.startsWith('/');
      if (bare && !args.path.startsWith('@vigie/')) return { path: args.path, external: true };
      return undefined;
    });
  },
};

await build({
  entryPoints: ['src/main.ts'],
  outfile: 'dist/main.js',
  bundle: true,
  platform: 'node',
  format: 'esm',
  target: 'node22',
  sourcemap: true,
  logLevel: 'info',
  plugins: [externalizeDependencies],
});
