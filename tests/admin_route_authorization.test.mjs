import fs from 'node:fs';
import path from 'node:path';

const ADMIN_API_DIR = path.resolve('src/app/api/admin');

function findRouteFiles(dir) {
  let results = [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const fullPath = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results = results.concat(findRouteFiles(fullPath));
    } else if (entry.name === 'route.ts' || entry.name === 'route.js') {
      results.push(fullPath);
    }
  }
  return results;
}

/**
 * Extracts the exact body of each exported HTTP method handler (from its `export ... function METHOD`
 * declaration to the next top-level `export ` declaration or EOF) so one secured handler in a file
 * cannot mask another unprotected handler in the same file.
 */
function extractExportedHandlers(content) {
  const handlerRegex = /^export\s+(?:async\s+)?function\s+(GET|POST|PUT|DELETE|PATCH)\b/gm;
  const matches = [];
  let match;
  while ((match = handlerRegex.exec(content)) !== null) {
    matches.push({ method: match[1], index: match.index });
  }

  return matches.map((m, idx) => {
    const end = idx + 1 < matches.length ? matches[idx + 1].index : content.length;
    return {
      method: m.method,
      body: content.slice(m.index, end),
    };
  });
}

function auditAdminRoutes() {
  console.log('Auditing admin route handlers (per-method) for mandatory requireAdmin() enforcement...');
  const files = findRouteFiles(ADMIN_API_DIR);
  let failed = 0;
  let checkedHandlers = 0;

  for (const file of files) {
    const relativePath = path.relative(process.cwd(), file);
    const content = fs.readFileSync(file, 'utf8');
    const handlers = extractExportedHandlers(content);

    for (const { method, body } of handlers) {
      checkedHandlers++;
      const hasRequireAdmin = /\brequireAdmin\s*\(/.test(body);
      if (!hasRequireAdmin) {
        console.error(`  FAIL: [${relativePath}] method ${method} lacks per-handler requireAdmin() verification!`);
        failed++;
      } else {
        console.log(`  PASS: [${relativePath}] method ${method} enforces requireAdmin()`);
      }
    }
  }

  if (failed > 0) {
    console.error(`\nFAILED: ${failed} admin route method(s) lack per-handler requireAdmin() check.`);
    process.exit(1);
  } else {
    console.log(
      `\nSUCCESS: All ${checkedHandlers} exported admin route handlers across ${files.length} files enforce requireAdmin().`
    );
  }
}

auditAdminRoutes();
