import path from "node:path";
import ts from "typescript";
import { packages, workspace } from "./packages.mjs";

// ESLint sees only the written keyword. This walks what TypeScript inferred, in the sources, and fails on every name, written type and answer of a function that is `any`, although nobody wrote it there. What a user reads in a hover is the same.

const findings = [];
let count = 0;

const isName = (node) =>
  (ts.isParameter(node) ||
    ts.isVariableDeclaration(node) ||
    ts.isPropertyDeclaration(node) ||
    ts.isPropertySignature(node) ||
    ts.isBindingElement(node)) &&
  ts.isIdentifier(node.name);

// The parts of a template and of a heritage clause are type nodes too, but no types of their own.
const isWrittenType = (node) =>
  ts.isTypeNode(node) &&
  !ts.isExpressionWithTypeArguments(node) &&
  !ts.isTemplateLiteralTypeSpan(node);

for (const { directory } of packages) {
  const root = path.join(workspace, directory);

  const { config } = ts.readConfigFile(
    path.join(root, "tsconfig.json"),
    ts.sys.readFile,
  );

  const { fileNames, options } = ts.parseJsonConfigFileContent(
    config,
    ts.sys,
    root,
  );

  const program = ts.createProgram({ rootNames: fileNames, options });
  const checker = program.getTypeChecker();

  const getAnswers = (node) => {
    const signature = checker.getSignatureFromDeclaration(node);

    if (signature === undefined) {
      return [];
    }

    const answer = checker.getReturnTypeOfSignature(signature);

    return [answer, checker.getAwaitedType(answer) ?? answer];
  };

  const getTypes = (node) => {
    if (isName(node)) {
      return [checker.getTypeAtLocation(node)];
    }

    if (ts.isFunctionLike(node)) {
      return getAnswers(node);
    }

    if (isWrittenType(node)) {
      return [checker.getTypeFromTypeNode(node)];
    }

    return [];
  };

  for (const source of program.getSourceFiles()) {
    const isOwn = source.fileName.startsWith(path.join(root, "src"));

    // A contract is wrong on purpose.
    if (!isOwn || /\.contracts\.ts$/.test(source.fileName)) {
      continue;
    }

    const visit = (node) => {
      const types = getTypes(node);

      if (types.length > 0) {
        count += 1;
      }

      if (types.some((type) => type.flags & ts.TypeFlags.Any)) {
        const { line } = source.getLineAndCharacterOfPosition(
          node.getStart(source),
        );

        findings.push(
          `${path.relative(workspace, source.fileName)}:${line + 1}: any in "${node.getText(source).split("\n")[0]}"`,
        );
      }

      ts.forEachChild(node, visit);
    };

    visit(source);
  }
}

if (findings.length > 0) {
  console.error(findings.join("\n"));
  process.exit(1);
}

console.log(`None of ${count} names, types and answers is any.`);
