package com.werules.bodyisatempo;

import android.net.Uri;
import android.webkit.WebResourceRequest;
import android.webkit.WebResourceResponse;
import android.webkit.WebView;
import com.getcapacitor.Bridge;
import com.getcapacitor.BridgeWebViewClient;
import java.util.Map;

/** Capacitor's web view client, serving the app's own folder pages from their index.html (see StaticRoutes). */
class StaticExportWebViewClient extends BridgeWebViewClient {

    private final Bridge bridge;

    StaticExportWebViewClient(Bridge bridge) {
        super(bridge);
        this.bridge = bridge;
    }

    @Override
    public WebResourceResponse shouldInterceptRequest(WebView view, WebResourceRequest request) {
        Uri url = request.getUrl();
        String file = StaticRoutes.indexFor(url.getPath());
        if (file == null || !bridge.getHost().equals(url.getHost())) {
            return super.shouldInterceptRequest(view, request);
        }
        return super.shouldInterceptRequest(view, withUrl(request, url.buildUpon().path(file).build()));
    }

    private static WebResourceRequest withUrl(WebResourceRequest request, Uri url) {
        return new WebResourceRequest() {
            @Override
            public Uri getUrl() {
                return url;
            }

            @Override
            public boolean isForMainFrame() {
                return request.isForMainFrame();
            }

            @Override
            public boolean isRedirect() {
                return request.isRedirect();
            }

            @Override
            public boolean hasGesture() {
                return request.hasGesture();
            }

            @Override
            public String getMethod() {
                return request.getMethod();
            }

            @Override
            public Map<String, String> getRequestHeaders() {
                return request.getRequestHeaders();
            }
        };
    }
}
