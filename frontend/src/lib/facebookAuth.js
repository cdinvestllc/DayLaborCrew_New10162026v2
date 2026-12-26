const FACEBOOK_SDK_URL = "https://connect.facebook.net/en_US/sdk.js";
let facebookSdkPromise = null;
let initializedFacebookAppId = null;

function loadFacebookSdk(appId, version = "v27.0") {
  if (!appId) return Promise.reject(new Error("Facebook sign-in is not configured yet."));
  if (window.FB && initializedFacebookAppId === appId) return Promise.resolve(window.FB);
  if (facebookSdkPromise) return facebookSdkPromise;

  facebookSdkPromise = new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error, sdk) => {
      if (settled) return;
      settled = true;
      window.clearTimeout(timeoutId);
      if (error) {
        facebookSdkPromise = null;
        reject(error);
      } else {
        initializedFacebookAppId = appId;
        resolve(sdk);
      }
    };
    const timeoutId = window.setTimeout(
      () => finish(new Error("Facebook sign-in could not load. Check your connection and try again.")),
      15000
    );

    window.fbAsyncInit = () => {
      try {
        window.FB.init({
          appId,
          cookie: true,
          xfbml: false,
          version,
        });
        finish(null, window.FB);
      } catch {
        finish(new Error("Facebook sign-in could not initialize."));
      }
    };

    let script = document.getElementById("facebook-jssdk");
    if (!script) {
      script = document.createElement("script");
      script.id = "facebook-jssdk";
      script.async = true;
      script.defer = true;
      script.crossOrigin = "anonymous";
      script.src = FACEBOOK_SDK_URL;
      script.onerror = () => finish(new Error("Facebook sign-in could not load."));
      document.head.appendChild(script);
    } else if (window.FB && !initializedFacebookAppId) {
      window.fbAsyncInit();
    }
  });

  return facebookSdkPromise;
}

export async function requestFacebookAccessToken(appId, version = "v27.0") {
  const sdk = await loadFacebookSdk(appId, version);
  return new Promise((resolve, reject) => {
    try {
      sdk.login(
        response => {
          const token = response?.authResponse?.accessToken;
          if (response?.status === "connected" && token) {
            resolve(token);
          } else {
            reject(new Error("Facebook sign-in was cancelled or not completed."));
          }
        },
        { scope: "public_profile,email", return_scopes: true }
      );
    } catch {
      reject(new Error("Facebook sign-in could not be started. Please try again."));
    }
  });
}
