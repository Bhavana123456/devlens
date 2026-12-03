import ts from "typescript";
import type { EdgeKind } from "@devlens/domain";

/** An import-like reference found in one file, before it is resolved to a file. */
export interface RawImport {
  /** The specifier text. For non-literal arguments this is the source text, e.g. `name`. */
  specifier: string;
  kind: EdgeKind;
  /** 1-based line of the statement. */
  line: number;
  /** false for import(variable) / require(variable): cannot be known statically. */
  literal: boolean;
}

function scriptKindFor(path: string): ts.ScriptKind {
  if (/\.tsx$/.test(path)) return ts.ScriptKind.TSX;
  if (/\.jsx$/.test(path)) return ts.ScriptKind.JSX;
  if (/\.[cm]?ts$/.test(path)) return ts.ScriptKind.TS;
  return ts.ScriptKind.JS;
}

function literalText(node: ts.Node | undefined): string | undefined {
  if (node && (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node))) return node.text;
  return undefined;
}

/**
 * Finds imports, re-exports, require() and import() in a source file using the
 * TypeScript parser. The parser never executes code and recovers from syntax
 * errors, so malformed files yield whatever imports are still recognisable.
 */
export function extractImports(filePath: string, source: string): RawImport[] {
  const sf = ts.createSourceFile(filePath, source, ts.ScriptTarget.Latest, true, scriptKindFor(filePath));
  const found: RawImport[] = [];

  const add = (specifier: ts.Node, kind: EdgeKind, at: ts.Node): void => {
    const text = literalText(specifier);
    found.push({
      specifier: text ?? specifier.getText(sf),
      kind,
      line: sf.getLineAndCharacterOfPosition(at.getStart(sf)).line + 1,
      literal: text !== undefined,
    });
  };

  const visit = (node: ts.Node): void => {
    if (ts.isImportDeclaration(node)) {
      add(node.moduleSpecifier, "import", node);
    } else if (ts.isExportDeclaration(node) && node.moduleSpecifier) {
      add(node.moduleSpecifier, "export-from", node);
    } else if (
      ts.isImportEqualsDeclaration(node) &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      add(node.moduleReference.expression, "require", node);
    } else if (ts.isCallExpression(node) && node.arguments.length > 0) {
      const callee = node.expression;
      if (callee.kind === ts.SyntaxKind.ImportKeyword) add(node.arguments[0]!, "dynamic-import", node);
      else if (ts.isIdentifier(callee) && callee.text === "require") add(node.arguments[0]!, "require", node);
    } else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument)) {
      add(node.argument.literal, "import", node);
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);

  return found;
}
