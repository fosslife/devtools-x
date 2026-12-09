// TypeScript 7 (the Go port) ships no JS compiler API, which typescript-eslint
// needs to parse files. Give typescript-eslint the TS 6 JS build as a private
// dependency while `tsc` keeps using TypeScript 7.
// Remove this hook once typescript-eslint supports TypeScript 7.
const TS6 = "npm:@typescript/typescript6@^6.0.2";

function usesTsApi(name) {
  return (
    name === "typescript-eslint" ||
    name.startsWith("@typescript-eslint/") ||
    name === "ts-api-utils" // typescript-eslint helper that also calls the TS API
  );
}

function readPackage(pkg) {
  if (usesTsApi(pkg.name) && pkg.peerDependencies?.typescript) {
    delete pkg.peerDependencies.typescript;
    pkg.dependencies = { ...pkg.dependencies, typescript: TS6 };
  }
  return pkg;
}

module.exports = { hooks: { readPackage } };
