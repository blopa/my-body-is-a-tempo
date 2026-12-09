package com.werules.bodyisatempo;

/**
 * Where a page of the static export lives. Next writes /en/ as en/index.html, but Capacitor's local server answers
 * every path without a file extension with the ROOT index.html, which is the language redirect: it would send the
 * web view to /en/ again, forever. So a folder is asked for by its file.
 */
final class StaticRoutes {

    private StaticRoutes() {}

    /** "/en/" -> "/en/index.html". Null when the path needs no rewriting (the root and real files). */
    static String indexFor(String path) {
        if (path == null || path.length() < 2 || !path.endsWith("/")) {
            return null;
        }
        return path + "index.html";
    }
}
