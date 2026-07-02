"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
Object.defineProperty(exports, "__esModule", { value: true });
exports.RouteRegistrar = void 0;
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
const generator_1 = require("./generator");
// 先頭1文字だけ小文字化するヘルパー（レジストリキー生成用）
function lowerFirst(value) {
    return value.charAt(0).toLowerCase() + value.slice(1);
}
/**
 * 生成した React ページを既存の registry.ts / App.tsx へ自動登録するクラス。
 *
 * 「簡易作成機能」として成立させるため、ddl-converter 実行だけで
 * 画面が実際に URL からアクセス可能な状態まで持っていくことを目的とする。
 * 既存プロジェクトの規約（pageRegistry + App.tsx の Route 定義）に沿って追記する。
 * 何度実行しても同じ結果になるよう、追記前に既存有無をチェックする（冪等性）。
 */
class RouteRegistrar {
    reactPath;
    generator;
    constructor(reactPath) {
        this.reactPath = path.resolve(reactPath);
        this.generator = new generator_1.CodeGenerator();
    }
    registerRoute(table) {
        const modelName = this.generator.toModelName(table.table_name);
        const registryKey = lowerFirst(modelName);
        const routePath = `/dashboard/${lowerFirst(modelName)}`;
        const label = table.logical_name || modelName;
        this.patchRegistry(modelName, registryKey, label);
        this.patchApp(modelName, registryKey, routePath);
    }
    patchRegistry(modelName, registryKey, label) {
        const registryPath = path.join(this.reactPath, "src", "pages", "registry.ts");
        if (!fs.existsSync(registryPath)) {
            console.warn(`registry.ts not found, skipping route registration: ${registryPath}`);
            return;
        }
        let content = fs.readFileSync(registryPath, "utf-8");
        const importLine = `const ${modelName}Page = lazy(() => import("./${modelName}"));`;
        // 既に登録済みなら何もしない（冪等性の確保）
        if (content.includes(importLine) && content.includes(`${registryKey}: {`)) {
            console.log(`registry.ts already contains an entry for ${modelName}. Skipping.`);
            return;
        }
        // 1. lazy import 文の追加（既存の lazy import 群の直後に挿入）
        if (!content.includes(importLine)) {
            const lazyImportRegex = /^const \w+ = lazy\(\(\) => import\([^)]*\)\);\s*$/gm;
            const matches = [...content.matchAll(lazyImportRegex)];
            if (matches.length > 0) {
                const lastMatch = matches[matches.length - 1];
                const insertPos = lastMatch.index + lastMatch[0].length;
                content = content.slice(0, insertPos) + `\n${importLine}` + content.slice(insertPos);
            }
            else {
                console.warn("Could not find existing lazy import block in registry.ts; import line not inserted.");
            }
        }
        // 2. pageRegistry へのエントリ追加（"将来の機能追加ポイント" コメントの直前に挿入）
        if (!content.includes(`${registryKey}: {`)) {
            const entryCode = `  // ===== ${label} (ddl-converter 自動生成) =====\n` +
                `  ${registryKey}: {\n` +
                `    component: ${modelName}Page,\n` +
                `    label: "${label}",\n` +
                `    requiresAuth: true,\n` +
                `  },\n\n`;
            const anchor = "  // ===== 将来の機能追加ポイント =====";
            if (content.includes(anchor)) {
                content = content.replace(anchor, `${entryCode}${anchor}`);
            }
            else {
                // アンカーが見つからない場合は pageRegistry オブジェクトの閉じ括弧の直前に挿入
                const closeIdx = content.indexOf("\n};", content.indexOf("export const pageRegistry"));
                if (closeIdx !== -1) {
                    content = content.slice(0, closeIdx) + `\n${entryCode.trimEnd()}` + content.slice(closeIdx);
                }
                else {
                    console.warn("Could not find insertion point for pageRegistry entry in registry.ts.");
                }
            }
        }
        fs.writeFileSync(registryPath, content, "utf-8");
        console.log(`Registered ${modelName} in registry.ts (key: ${registryKey}).`);
    }
    patchApp(modelName, registryKey, routePath) {
        const appPath = path.join(this.reactPath, "src", "App.tsx");
        if (!fs.existsSync(appPath)) {
            console.warn(`App.tsx not found, skipping route registration: ${appPath}`);
            return;
        }
        let content = fs.readFileSync(appPath, "utf-8");
        // 既に登録済みなら何もしない（冪等性の確保）
        if (content.includes(`path="${routePath}"`)) {
            console.log(`App.tsx already contains a route for ${modelName}. Skipping.`);
            return;
        }
        const routeCode = `        {/* ===== ${modelName} (ddl-converter 自動生成) ===== */}\n` +
            `        <Route\n` +
            `          path="${routePath}"\n` +
            `          element={\n` +
            `            <PrivateRoute>\n` +
            `              <Suspense fallback={<LoadingFallback />}>\n` +
            `                <AppLayout>\n` +
            `                  <pageRegistry.${registryKey}.component />\n` +
            `                </AppLayout>\n` +
            `              </Suspense>\n` +
            `            </PrivateRoute>\n` +
            `          }\n` +
            `        />\n\n`;
        const anchor = "        {/* デフォルトリダイレクト */}";
        if (content.includes(anchor)) {
            content = content.replace(anchor, `${routeCode}${anchor}`);
        }
        else {
            // アンカーが見つからない場合は </Routes> の直前に挿入
            const closeIdx = content.indexOf("</Routes>");
            if (closeIdx !== -1) {
                content = content.slice(0, closeIdx) + routeCode + content.slice(closeIdx);
            }
            else {
                console.warn("Could not find insertion point for Route in App.tsx.");
                return;
            }
        }
        fs.writeFileSync(appPath, content, "utf-8");
        console.log(`Registered route ${routePath} for ${modelName} in App.tsx.`);
    }
}
exports.RouteRegistrar = RouteRegistrar;
