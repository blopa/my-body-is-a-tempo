package com.werules.bodyisatempo;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertNull;

import org.junit.Test;

public class StaticRoutesTest {

    @Test
    public void aLanguagePageIsServedFromItsIndexFile() {
        assertEquals("/en/index.html", StaticRoutes.indexFor("/en/"));
        assertEquals("/pt-br/index.html", StaticRoutes.indexFor("/pt-br/"));
        assertEquals("/en/privacy/index.html", StaticRoutes.indexFor("/en/privacy/"));
    }

    @Test
    public void theRootAndRealFilesAreLeftAlone() {
        assertNull(StaticRoutes.indexFor("/"));
        assertNull(StaticRoutes.indexFor(""));
        assertNull(StaticRoutes.indexFor(null));
        assertNull(StaticRoutes.indexFor("/assets/music/toe.mp3"));
        assertNull(StaticRoutes.indexFor("/en/index.html"));
    }
}
