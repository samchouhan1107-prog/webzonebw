/* ==========================================================
   WEBZONE ER — EXTENDED REALITY & PHOTO STUDIO ENGINE
   Cartoonist Shaders • Auto-HD Enhancer • Trending Magazines
   ========================================================== */

"use strict";

const WEBZONEBW_API_BASE = "";
const WEBZONEBW_SESSION_KEY = "webzonebw_session_id";

function webzonebwApiFetch(path, options = {}) {
  const headers = new Headers(options.headers || {});
  const sessionId = sessionStorage.getItem(WEBZONEBW_SESSION_KEY);
  if (sessionId) {
    headers.set("X-Session-Id", sessionId);
  }
  return fetch(WEBZONEBW_API_BASE + path, { ...options, headers });
}

document.addEventListener("DOMContentLoaded", () => {
  initWebZoneERStudio();
});

// Initialize Enhanced FaceFilter Background Environments
if (typeof window.WebZoneBW !== 'undefined' && 
    window.WebZoneBW.EnhancedFaceFilter && 
    window.WebZoneBW.EnhancedFaceFilter.BackgroundEnvironmentManager) {
  
  const BackgroundEnvironmentManager = window.WebZoneBW.EnhancedFaceFilter.BackgroundEnvironmentManager;
  const backgroundManager = new BackgroundEnvironmentManager();
  
  // Initialize enhanced environments
  backgroundManager.initialize().catch(console.error);
  
  // Add to global scope for access
  window.WebZoneBW.BackgroundManager = backgroundManager;
}

function initWebZoneERStudio() {
  // Buttons & Controls
  const startBtn = document.getElementById("cameraStageStartBtn") || document.getElementById("startExperienceBtn");
  const demoBtn = document.getElementById("cameraStageDemoBtn") || document.getElementById("startDemoBtn");
  const stopBtn = document.getElementById("cameraStageStopBtn") || document.getElementById("stopExperienceBtn");
  const snapBtn =
    document.getElementById("capturePhotoBtn") ||
    document.getElementById("snapPhotoBtn");
  const audioBtn = document.getElementById("toggleAudioBtn");
  const flipBtn = document.getElementById("flipCameraBtn");
  const faceHudToggle = document.getElementById("toggleFaceHudBtn");

  // Floating Camera Overlay Actions (Snapchat / Instagram style)
  const flipBtnFloating = document.getElementById("flipCameraBtnFloating");
  const studioLightBtnFloating = document.getElementById(
    "studioLightBtnFloating",
  );
  const autoHdBtnFloating = document.getElementById("autoHdBtnFloating");
  const faceHudToggleFloating = document.getElementById(
    "toggleFaceHudBtnFloating",
  );
  const shutterFlashOverlay = document.getElementById("shutterFlashOverlay");

  /*
   * IMPORTANT:
   * The HTML uses .er-lens-bubble.
   * Keep the selector aligned with the actual ER lens carousel.
   */
  const snapLensBubbles = document.querySelectorAll(".er-lens-bubble");
  const snapLensTrack = document.getElementById("snapLensTrack");

  // Studio Mode Tabs (Camera vs Upload)
  const modeCameraBtn = document.getElementById("modeCameraBtn");
  const modeUploadBtn = document.getElementById("modeUploadBtn");
  const uploadDropzone = document.getElementById("uploadDropzone");
  const imageFileInput = document.getElementById("imageFileInput");

  // Quality Enhancer Toggles
  const autoHdBtn = document.getElementById("autoHdBtn");
  const denoiseBtn = document.getElementById("denoiseBtn");
  const studioLightBtn = document.getElementById("studioLightBtn");

  // Magazine Controls
  const magPanel = document.getElementById("magazineEditorPanel");
  const magItemBtns = document.querySelectorAll(".magazine-item-btn");
  const magHeadlineInput = document.getElementById("magHeadlineInput");
  const magSubheadInput = document.getElementById("magSubheadInput");

  // DOM Elements
  const video = document.getElementById("cameraVideo");
  const canvas = document.getElementById("cameraCanvas");
  const placeholder = document.getElementById("cameraPlaceholder");
  const filterBtns = [];
  const tabBtns = [];
  const snapshotModal = document.getElementById("snapshotModal");
  const closeSnapshotModalBtn = document.getElementById("closeSnapshotModalBtn");

  // ==========================================================
  // TEST MODE / EXPLORE SAMPLE IMAGES
  // ==========================================================

  const testModeBtn = document.getElementById("testModeBtn");
  const downloadLink = document.getElementById("downloadSnapshotBtn");
  const capturePhotoText = document.getElementById("capturePhotoText");
  let fallbackSnapshotUrl = null;

  // Camera & Microphone Permission Alert Elements
  const permissionAlertModal = document.getElementById("permissionAlertModal");

  const permAlertTitle = document.getElementById("permAlertTitle");

  const permAlertBadge = document.getElementById("permAlertBadge");

  const permAlertMessage = document.getElementById("permAlertMessage");

  const permAlertIcon = document.getElementById("permAlertIcon");

  const permAlertIconWrap = document.getElementById("permAlertIconWrap");

  const permAlertCloseBtn = document.getElementById("permAlertCloseBtn");

  const permRetryBtn = document.getElementById("permRetryBtn");

  const permDemoBtn = document.getElementById("permDemoBtn");

  const permUploadBtn = document.getElementById("permUploadBtn");

  const permAllowBtn = document.getElementById("permAllowBtn");

  const permDismissBtn = document.getElementById("permDismissBtn");

  const micStatusIndicator = document.getElementById("micStatusIndicator");

  if (!canvas || !video) {
    console.warn("[WEBZONE ER] Camera canvas or video element was not found.");
    return;
  }

  const ctx = canvas.getContext("2d", {
    willReadFrequently: true,
  });

  let mediaStream = null;
  let animFrameId = null;

  let studioMode = "camera"; // "camera" | "upload"
  let uploadedImage = null;

  // Filters & Effects State
  let currentFilter = "cartoon";
  let activeMagazine = "none";
  // Remembers the premium lens the user tried to select while locked, so
  // that a successful checkout immediately unlocks and applies it instead
  // of requiring a second manual click.
  let pendingLensUnlockRequest = null;
  let showFaceHud = false;
  let isFaceTrackingEnabled = true;

  let isAutoHdEnabled = true;
  let isStudioLightEnabled = true;
  let isDenoiseEnabled = true;

  let isFacingUser = true;
  let isDemoMode = false;
  let isCameraStarting = false;

  // Quality Scaling State (10-100 scale)
  let qualityScale = 75; // Default quality
  let lastQualityChange = 0;

  // ==========================================================
  // CAMERA CAPABILITY DETECTION — additive, backward-compatible
  // Detects flash/torch, zoom range, resolution limits, and
  // multi-camera switching support. Never changes existing
  // behaviour; only enhances when hardware supports it.
  // ==========================================================
  const erCameraCapabilities = {
    hasFlash: false,
    hasTorch: false,
    hasZoom: false,
    hasCameraSwitch: false,
    minZoom: 1.0,
    maxZoom: 1.0,
    optimalWidth: 1280,
    optimalHeight: 720,
    detected: false,
  };

  let erCurrentZoom = 1.0;
  let erTorchEnabled = false;
  let erCameraRecoveryTimer = null;
  let erCameraRecoveryAttempts = 0;
  const ER_CAMERA_MAX_RECOVERY_ATTEMPTS = 3;

  // Detect camera capabilities by examining track constraints.
  // Called once a live stream is available; results cached.
  async function erDetectCameraCapabilities() {
    if (erCameraCapabilities.detected) return erCameraCapabilities;
    if (!mediaStream) return erCameraCapabilities;

    const tracks = mediaStream.getVideoTracks();
    if (!tracks || tracks.length === 0) return erCameraCapabilities;

    const track = tracks[0];

    // Multi-camera switching
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cameras = devices.filter((d) => d.kind === "videoinput");
      erCameraCapabilities.hasCameraSwitch = cameras.length > 1;
    } catch (e) {
      erCameraCapabilities.hasCameraSwitch = false;
    }

    // Capabilities via MediaTrackCapabilities
    try {
      const caps = track.getCapabilities();
      if (caps) {
        // Zoom range
        if (caps.zoom) {
          erCameraCapabilities.hasZoom = true;
          erCameraCapabilities.minZoom = Number(caps.zoom.min || 1.0);
          erCameraCapabilities.maxZoom = Number(caps.zoom.max || 1.0);
        }
        // Torch / flash
        if (caps.torch) {
          erCameraCapabilities.hasTorch = true;
          erCameraCapabilities.hasFlash = true;
        }
      }
    } catch (e) {
      // getCapabilities not supported — defaults stay
    }

    // Resolution hint from current settings
    try {
      const settings = track.getSettings();
      if (settings.width) erCameraCapabilities.optimalWidth = settings.width;
      if (settings.height) erCameraCapabilities.optimalHeight = settings.height;
    } catch (e) {
      // keep defaults
    }

    erCameraCapabilities.detected = true;
    return erCameraCapabilities;
  }

  // Apply zoom level to the active video track.
  // Levels: 0.1x, 1.0x, 2.0x where hardware supports it.
  async function erSetZoomLevel(level) {
    if (!mediaStream) return false;
    const caps = erCameraCapabilities;
    if (!caps.hasZoom) {
      // Zoom unsupported — report but keep UI in sync
      showSwipeToast("🔍", "Zoom not supported on this camera");
      return false;
    }

    const clamped = Math.max(caps.minZoom, Math.min(caps.maxZoom, Number(level) || 1.0));
    erCurrentZoom = clamped;

    const tracks = mediaStream.getVideoTracks();
    for (const track of tracks) {
      try {
        await track.applyConstraints({ advanced: [{ zoom: clamped }] });
      } catch (e) {
        // Some browsers reject zoom via applyConstraints; try facingMode-preserving fallback
        console.warn("[WEBZONE ER] Zoom applyConstraints failed:", e);
        return false;
      }
    }

    const zoomBtn = document.getElementById("zoomLevelText");
    if (zoomBtn) zoomBtn.textContent = clamped.toFixed(1) + "x";
    showSwipeToast("🔍", "Zoom " + clamped.toFixed(1) + "x");
    return true;
  }

  // Cycle through supported zoom levels: 0.1x → 1.0x → 2.0x → 0.1x
  async function erCycleZoom() {
    if (!erCameraCapabilities.hasZoom) {
      await erDetectCameraCapabilities();
      if (!erCameraCapabilities.hasZoom) return false;
    }

    let next = erCurrentZoom;
    if (erCurrentZoom <= 1.0) next = 2.0;
    else if (erCurrentZoom < 2.0) next = 2.0;
    else next = erCameraCapabilities.minZoom;

    // Clamp to supported range
    next = Math.max(erCameraCapabilities.minZoom, Math.min(erCameraCapabilities.maxZoom, next));
    return await erSetZoomLevel(next);
  }

  // Toggle flash/torch on the active video track.
  async function erToggleFlash() {
    if (!mediaStream) return false;
    if (!erCameraCapabilities.hasTorch) {
      await erDetectCameraCapabilities();
      if (!erCameraCapabilities.hasTorch) {
        showSwipeToast("⚡", "Flash not supported on this camera");
        return false;
      }
    }

    erTorchEnabled = !erTorchEnabled;
    const tracks = mediaStream.getVideoTracks();
    for (const track of tracks) {
      try {
        await track.applyConstraints({ advanced: [{ torch: erTorchEnabled }] });
      } catch (e) {
        console.warn("[WEBZONE ER] Torch applyConstraints failed:", e);
        erTorchEnabled = false;
        return false;
      }
    }

    const flashBtn = document.getElementById("flashLightBtn");
    if (flashBtn) {
      flashBtn.setAttribute("aria-pressed", String(erTorchEnabled));
      flashBtn.classList.toggle("flash-active", erTorchEnabled);
    }
    showSwipeToast(erTorchEnabled ? "🔦" : "💡", erTorchEnabled ? "Torch ON" : "Torch OFF");
    return true;
  }

  // Recover a stalled or disconnected camera stream.
  async function erRecoverCamera() {
    if (erCameraRecoveryAttempts >= ER_CAMERA_MAX_RECOVERY_ATTEMPTS) {
      console.warn("[WEBZONE ER] Max camera recovery attempts reached");
      showSwipeToast("⚠️", "Camera recovery failed — please restart");
      return false;
    }

    erCameraRecoveryAttempts++;
    console.warn(`[WEBZONE ER] Camera recovery attempt ${erCameraRecoveryAttempts}`);

    try {
      await startCamera();
      erCameraRecoveryAttempts = 0;
      return true;
    } catch (e) {
      console.warn("[WEBZONE ER] Camera recovery failed:", e);
      // Retry after delay
      erCameraRecoveryTimer = window.setTimeout(() => {
        erRecoverCamera();
      }, 1500);
      return false;
    }
  }

  // Clean up camera recovery timer
  function erCancelCameraRecovery() {
    if (erCameraRecoveryTimer) {
      window.clearTimeout(erCameraRecoveryTimer);
      erCameraRecoveryTimer = null;
    }
    erCameraRecoveryAttempts = 0;
  }

  // Handle camera device disconnection / reconnection
  function erSetupDeviceChangeListener() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.addEventListener) return;
    navigator.mediaDevices.addEventListener("devicechange", async () => {
      if (!mediaStream) return;
      const tracks = mediaStream.getVideoTracks();
      const live = tracks.some((t) => t.readyState === "live");
      if (!live) {
        showSwipeToast("📷", "Camera disconnected");
        erCancelCameraRecovery();
        erRecoverCamera();
      }
    });
  }

  // Get display name for filter
  function getFilterDisplayName(filter) {
    const names = {
      'cartoon': '🎨 Anime Cel',
      'hershey': '🍫 HERSHEY',
      'hershey-dark': '🍫 HERSHEY DARK',
      'hershey-caramel': '🍯 HERSHEY CARAMEL',
      'sunglasses': '🕶️ Designer Aviators',
      'halo': '👑 Angel Halo',
      'goldenhour': '🌟 Golden Hour',
      'cinematic': '🎬 35mm Film',
      'volcanic-lava': '🌋 Volcanic Lava',
      'noir': '🖤 Leica Noir',
      'vintage90s': '🎞️ Retro 90s',
      'glitch': '⚡ Digital Glitch',
      'space': '🚀 Deep Space',
      'cyberpunk': '💡 Neon Cyberpunk',
      'popart': '🎭 Pop Art',
      'studiohd': '📷 Studio HD',
      'ai-background': '🤖 AI Background',
      'ghost-pose': '👻 Ghost Aura',
      'pose-frame': '📸 Pose Frame',
      'pumpkin-pose': '🎃 Pumpkin Pose',
      'witch-ritual': '🧙 Witch Ritual',
      'vr-nebula': '🌌 VR Nebula',
      'haunted-forest': '🌲 Haunted Forest',
      'vr-cyberdeck': '🖥️ VR Cyberdeck',
      'vr-mansion': '🏚️ VR Mansion',
      'dollar-rain': '💎 Dollar Rain',
      'celebrity-spotlight': '⭐ Celebrity Spotlight',
      'mother_care': '👶 Mother Care'
    };
    return names[filter] || filter;
  }

  // ==========================================================
  // CAMERA INITIALIZATION & STREAM MANAGEMENT
  // ==========================================================

  // Initialize camera with proper error handling
  async function initCamera() {
    try {
      console.log('[WEBZONE ER] Initializing camera...');
      
      const constraints = {
        video: {
          width: { ideal: 1280 },
          height: { ideal: 720 },
          facingMode: 'user',
          frameRate: { ideal: 30 }
        },
        audio: false
      };

      // Request camera access
      mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      
      // Set up video element
      if (video) {
        video.srcObject = mediaStream;
        video.onloadedmetadata = () => {
          video.play().catch(err => {
            console.warn('[WEBZONE ER] Video play failed:', err);
          });
        };
        
        // Set canvas dimensions to match video
        canvas.width = video.videoWidth || 640;
        canvas.height = video.videoHeight || 480;
        
        // Hide placeholder and show video
        placeholder.style.display = 'none';
        video.style.display = 'block';
        canvas.style.display = 'block';
        
        // Start rendering loop
        startRenderLoop();
        
        // Auto-apply lens from shareable URL (e.g. ?filter=halo)
        applyUrlFilterIfPresent();
        
        console.log('[WEBZONE ER] Camera initialized successfully');
      }
    } catch (error) {
      console.error('[WEBZONE ER] Camera initialization failed:', error);
      showCameraError(error);
    }
  }

  // Show camera error with user-friendly message
  function showCameraError(error) {
    const placeholder = document.getElementById("cameraPlaceholder");
    const startBtn = document.getElementById("startExperienceBtn");
    
    if (placeholder) {
      placeholder.innerHTML = `
        <div class="camera-error">
          <div class="error-icon">⚠️</div>
          <h3>Camera Access Failed</h3>
          <p>${error.message || 'Unable to access camera. Please check permissions and try again.'}</p>
          <div class="error-actions">
            <button onclick="requestCameraPermission()" class="btn camera-btn-primary">Retry Camera</button>
            <button onclick="startDemoMode()" class="btn">Use Demo Mode</button>
            <button onclick="uploadPhoto()" class="btn">Upload Photo</button>
          </div>
        </div>
      `;
    }
  }

  // Request camera permission
  async function requestCameraPermission() {
    const placeholder = document.getElementById("cameraPlaceholder");
    if (placeholder) {
      placeholder.innerHTML = `
        <div class="camera-loading">
          <div class="loading-spinner">🔄</div>
          <h3>Requesting Camera Access...</h3>
          <p>Please allow camera access when prompted</p>
        </div>
      `;
    }
    
    await initCamera();
  }

  // Upload photo functionality
  function uploadPhoto() {
    const imageFileInput = document.getElementById("imageFileInput");
    if (imageFileInput) {
      imageFileInput.click();
    }
  }

  // Handle file upload
  function handleFileUpload(event) {
    const file = event.target.files[0];
    if (file && file.type.startsWith('image/')) {
      const reader = new FileReader();
      reader.onload = function(e) {
        const img = new Image();
        img.onload = function() {
          const canvas = document.getElementById("cameraCanvas");
          const ctx = canvas.getContext("2d");
          
          canvas.width = img.width;
          canvas.height = img.height;
          ctx.drawImage(img, 0, 0);
          
          // Apply current filter
          if (currentFilter && currentFilter !== 'none') {
            applyFilterToCanvas(ctx, canvas.width, canvas.height);
          }
          
          // Show canvas and hide video
          const video = document.getElementById("cameraVideo");
          video.style.display = 'none';
          canvas.style.display = 'block';
          
          isDemoMode = true;
        };
        img.src = e.target.result;
      };
      reader.readAsDataURL(file);
    }
  }

  // Start rendering loop
  function startRenderLoop() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
    }
    
    function render() {
      if (!isDemoMode && mediaStream && video && canvas) {
        // Real-time camera processing
        const ctx = canvas.getContext("2d");
        
        // Draw video frame to canvas
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
        
        // Apply current filter
        if (currentFilter && currentFilter !== 'none') {
          applyFilterToCanvas(ctx, canvas.width, canvas.height);
        }
        
        // Auto camera pose assist — framing hints from face tracking
        const now = performance.now();
        poseAssist.update(video, now);
      }
      
      animFrameId = requestAnimationFrame(render);
    }
    
    render();
  }

  // Apply filter to canvas
  function applyFilterToCanvas(ctx, w, h) {
    const time = Date.now();
    
    // Get filter configuration
    const filterConfig = allFilterConfigs.find(f => f.id === currentFilter);
    if (!filterConfig) return;
    
    /* UI/UX AUDIT FIX —
     * This path used a duplicated switch that referenced shader
     * functions that no longer exist (drawVintage90s, drawSunglasses,
     * drawCartoonShader, …), which crashed photo-upload rendering.
     * Route through the canonical master shader router instead so the
     * upload path renders exactly the same as the live camera path. */
    applyArtThemeShader(ctx, w, h, currentFilter, time);
  }

  // Event Listeners for Camera Controls
  function setupCameraEventListeners() {
    // Start Experience Button
    const startBtn = document.getElementById("startExperienceBtn");
    if (startBtn) {
      startBtn.addEventListener("click", async () => {
        isCameraStarting = true;
        await initCamera();
        isCameraStarting = false;
      });
    }
    
    // Demo Mode Button
    const demoBtn = document.getElementById("startDemoBtn");
    if (demoBtn) {
      demoBtn.addEventListener("click", () => {
        startDemoMode();
      });
    }
    
    // File Upload
    const imageFileInput = document.getElementById("imageFileInput");
    if (imageFileInput) {
      imageFileInput.addEventListener("change", handleFileUpload);
    }
    
    // Flip Camera
    const flipBtn = document.getElementById("flipCameraBtn");
    if (flipBtn) {
      flipBtn.addEventListener("click", flipCamera);
    }
    
    // Snap Photo
    const snapBtn = document.getElementById("snapPhotoBtn");
    if (snapBtn) {
      snapBtn.addEventListener("click", snapPhoto);
    }
    
    // Lens Bubbles
    const lensBubbles = document.querySelectorAll(".er-lens-bubble");
    lensBubbles.forEach(bubble => {
      bubble.addEventListener("click", () => {
        const filter = bubble.dataset.filter;
        selectFilter(filter);
      });
    });

    // Copy current lens link from dock header
    const copyLinkBtn = document.getElementById("copyLensLinkBtn");
    if (copyLinkBtn) {
      copyLinkBtn.addEventListener("click", () => {
        copyCurrentLensLink();
      });
    }
  }

  // Flip camera
  async function flipCamera() {
    isFacingUser = !isFacingUser;
    erStoreCameraPreferences();
    erSyncCameraFacingLabel();

    erCancelCameraRecovery();

    if (!mediaStream) {
      showSwipeToast("🔄", `${isFacingUser ? "Front" : "Back"} camera selected`);
      return;
    }

    mediaStream.getTracks().forEach((track) => track.stop());
    mediaStream = null;
    if (video) {
      video.pause();
      video.srcObject = null;
    }
    setCameraStageState("idle");
    await waitForCameraRelease(280);
    await startCamera();
  }

  function erSyncCameraFacingLabel() {
    const label = isFacingUser ? "Switch to back camera" : "Switch to front camera";
    [flipBtn, flipBtnFloating].filter(Boolean).forEach((button) => {
      button.setAttribute("aria-label", label);
      button.setAttribute("title", label);
    });
  }

  function createSnapshotBlob(sourceCanvas) {
    if (!sourceCanvas || !sourceCanvas.width || !sourceCanvas.height) {
      return Promise.reject(new Error("No camera frame is available to capture."));
    }

    const maxDimension = 1280;
    const scale = Math.min(1, maxDimension / Math.max(sourceCanvas.width, sourceCanvas.height));
    const output = document.createElement("canvas");
    output.width = Math.max(1, Math.round(sourceCanvas.width * scale));
    output.height = Math.max(1, Math.round(sourceCanvas.height * scale));
    const context = output.getContext("2d");
    if (!context) return Promise.reject(new Error("Snapshot processing is unavailable."));
    context.drawImage(sourceCanvas, 0, 0, output.width, output.height);

    return new Promise((resolve, reject) => {
      try {
        output.toBlob((blob) => {
          output.width = 0;
          output.height = 0;
          if (!blob) {
            reject(new Error("The browser could not encode this snapshot."));
            return;
          }
          resolve(blob);
        }, "image/jpeg", 0.78);
      } catch (error) {
        output.width = 0;
        output.height = 0;
        reject(error);
      }
    });
  }

  function captureSnapshot(sourceCanvas, filterId) {
    return createSnapshotBlob(sourceCanvas).then((blob) => {
      if (window.WEBZONEBW_GALLERY) {
        return window.WEBZONEBW_GALLERY.capture(blob, filterId, snapBtn);
      }

      const snapshotImg = document.getElementById("snapshotImg");
      if (fallbackSnapshotUrl) URL.revokeObjectURL(fallbackSnapshotUrl);
      fallbackSnapshotUrl = URL.createObjectURL(blob);
      if (snapshotImg) snapshotImg.src = fallbackSnapshotUrl;
      if (downloadLink) {
        downloadLink.href = fallbackSnapshotUrl;
        downloadLink.download = `webzone-er-${filterId || "snapshot"}.jpg`;
      }
      if (snapshotModal) {
        snapshotModal.classList.add("active");
        snapshotModal.setAttribute("aria-hidden", "false");
        closeSnapshotModalBtn?.focus();
      }
    }).catch((error) => {
      console.warn("[WEBZONEBW ER] Snapshot capture failed:", error);
      if (window.WEBZONEBW_GALLERY) {
        window.WEBZONEBW_GALLERY.setStatus(error.message || "Could not capture this snapshot.");
        if (!snapshotModal?.classList.contains("active")) {
          window.WEBZONEBW_GALLERY.open(snapBtn);
        }
      } else if (capturePhotoText) {
        capturePhotoText.textContent = error.message || "Could not capture this snapshot.";
      }
    });
  }

  // Snap photo
  function snapPhoto() {
    const sourceCanvas = document.getElementById("cameraCanvas");
    captureSnapshot(sourceCanvas, currentFilter);
  }

  const erPerf = {
    frame: 0,
    lastEnhance: 0,
    lastFaceUpdate: 0,
    processingMax: 960,
    mobileMax: 640,
    tabletMax: 800,
    enhancementInterval: 8,
    running: false,
  };

  // Initialize everything when DOM is ready
  // ==========================================================
  // URL-PARAM FILTER AUTO-SELECTION
  // Allows shareable lens links: /er/index.html?filter=halo
  // ==========================================================
  function readUrlFilterParam() {
    try {
      const params = new URLSearchParams(window.location.search);
      return params.get('filter') || null;
    } catch (e) {
      return null;
    }
  }

  let urlFilterApplied = false;

  function applyUrlFilterIfPresent() {
    if (urlFilterApplied) return;
    const urlFilter = readUrlFilterParam();
    if (urlFilter && allFilterConfigs.some((f) => f.id === urlFilter)) {
      selectFilter(urlFilter);
      urlFilterApplied = true;
      console.log(`[WEBZONE ER] URL filter auto-applied: ${urlFilter}`);
    }
  }

  // ==========================================================
  // COPY CURRENT LENS LINK — share the lens that is active right now
  // ==========================================================
  function copyCurrentLensLink() {
    const baseUrl = window.location.origin + window.location.pathname;
    const shareUrl = new URL(baseUrl);
    shareUrl.searchParams.set("filter", currentFilter || "cartoon");
    const urlText = shareUrl.toString();
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(urlText).then(() => {
        const btn = document.getElementById("copyLensLinkBtn");
        if (btn) {
          const original = btn.innerHTML;
          btn.innerHTML = "✅";
          setTimeout(() => { btn.innerHTML = original; }, 1400);
        }
      });
    } else {
      const ta = document.createElement("textarea");
      ta.value = urlText;
      ta.style.position = "fixed";
      ta.style.opacity = "0";
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
    }
    return urlText;
  }

  // ==========================================================
  // AUTO CAMERA POSE ASSIST
  // Auto-centers framing guidance when a face is detected.
  // Computes face offset from canvas center each frame so the
  // UI can nudge the user ("move closer / step back / center").
  // ==========================================================
  const poseAssist = {
    enabled: true,
    lastHintTime: 0,
    hintCooldownMs: 2500,
    centerThreshold: 0.10, // 10% of canvas dimension before hinting
    sizeThreshold: 0.18,   // face must occupy at least 18% of canvas height
    update(video, now) {
      if (!this.enabled || isDemoMode || !video || video.readyState < 2) return;
      if (UnifiedFaceTracker.faces.length === 0 || UnifiedFaceTracker.confidence === 0) return;

      const cx = faceBox.x;   // 0..1
      const cy = faceBox.y;   // 0..1
      const fh = faceBox.h;   // 0..1 face height ratio

      const dx = cx - 0.5;
      const dy = cy - 0.5;

      let hint = null;
      if (Math.abs(dx) > this.centerThreshold) {
        hint = dx > 0 ? 'move-left' : 'move-right';
      } else if (Math.abs(dy) > this.centerThreshold) {
        hint = dy > 0 ? 'move-up' : 'move-down';
      } else if (fh < this.sizeThreshold) {
        hint = 'move-closer';
      }

      const el = document.getElementById('poseAssistHint');
      if (hint) {
        const labels = {
          'move-left': '👈 Move left',
          'move-right': 'Move right 👉',
          'move-up': '👆 Move up',
          'move-down': 'Move down 👇',
          'move-closer': '📷 Move closer',
        };
        if (!el) {
          const hintEl = document.createElement('div');
          hintEl.id = 'poseAssistHint';
          hintEl.className = 'pose-assist-hint';
          hintEl.setAttribute('aria-live', 'polite');
          const viewport = document.getElementById('cameraViewport') || document.body;
          viewport.appendChild(hintEl);
          hintEl.textContent = labels[hint] || hint;
          this.lastHintTime = now;
        } else if (now - this.lastHintTime > this.hintCooldownMs) {
          el.textContent = labels[hint] || hint;
          this.lastHintTime = now;
        }
      } else if (el) {
        el.remove();
      }
    },
  };

  function initializeStudio() {
    console.log('[WEBZONE ER] Initializing studio...');
    
    // Set up event listeners
    setupCameraEventListeners();
    
    // Set initial filter (may be overridden by URL param once camera starts)
    currentFilter = 'cartoon';
    
    console.log('[WEBZONE ER] Studio initialized successfully');
  }

  // Start initialization when DOM is loaded
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', () => {
      window.setTimeout(initializeStudio, 0);
    }, { once: true });
  } else {
    window.setTimeout(initializeStudio, 0);
  }

  // Make functions globally available
  window.requestCameraPermission = requestCameraPermission;
  window.startDemoMode = startDemoMode;
  window.uploadPhoto = uploadPhoto;
  window.flipCamera = flipCamera;
  window.snapPhoto = snapPhoto;

  // ==========================================================
  // FACEFILTER ACCESS STATUS UPDATES
  // ==========================================================

  function updateFaceFilterUI() {
    // Update UI elements to show 24-hour access status
    const filterButtons = document.querySelectorAll('.er-lens-bubble');
    
    filterButtons.forEach(button => {
      const filterId = button.dataset.filter;
      if (filterId) {
        const config = allFilterConfigs.find(f => f.id === filterId);
        if (config && config.isPremium) {
          // Check if this is a 24-hour filter
          const is24HourFilter = ['halo', 'witch-ritual', 'haunted-forest', 'vr-cyberdeck', 'vr-mansion', 'pumpkin-pose'].includes(filterId);
          
          if (is24HourFilter) {
            // Update button to show 24-hour access status
            checkFaceFilterAccess(filterId).then(hasAccess => {
              if (hasAccess) {
                button.classList.add('unlocked');
                const label = button.querySelector('.lens-bubble-label');
                if (label) {
                  label.textContent = 'Use';
                }
              } else {
                button.classList.remove('unlocked');
                const label = button.querySelector('.lens-bubble-label');
                if (label) {
                  label.textContent = 'Unlock';
                }
              }
            });
          }
        }
      }
    });
  }

  // Initialize FaceFilter UI updates
  setInterval(updateFaceFilterUI, 30000); // Check every 30 seconds

  // Auto-refresh UI after payment
  window.addEventListener('load', function() {
    setTimeout(updateFaceFilterUI, 1000); // Initial refresh
  });

  // Refresh ALL lens lock/unlock UI (not just the 24-hour filter subset)
  // and resume any lens the user tried to open before being sent to
  // checkout, as soon as the license state changes (e.g. purchase success).
  function refreshLensAccessUI() {
    updateFaceFilterUI();

    if (typeof renderSmartLensTrack === "function") {
      renderSmartLensTrack();
    }

    if (pendingLensUnlockRequest && isUserPremium()) {
      const unlockedFilter = pendingLensUnlockRequest;
      pendingLensUnlockRequest = null;
      selectFilter(unlockedFilter);
    }
  }

  if (
    window.WEBZONEBW_LICENSE &&
    typeof window.WEBZONEBW_LICENSE.onStateChange === "function"
  ) {
    window.WEBZONEBW_LICENSE.onStateChange(refreshLensAccessUI);
  }

  // ==========================================================
  // MOBILE / TABLET PERFORMANCE GUARD
  // Keep the live camera smooth by separating the browser
  // camera resolution from the effect-processing resolution.
  // Full-resolution getImageData() on every frame can stall
  // mobile GPUs and make the camera appear frozen.
  // ==========================================================
  // ==========================================================
  // QUALITY SCALING SYSTEM (10-100 scale)
  // Dynamically adjusts rendering quality based on scale
  // ==========================================================
  function getQualitySettings() {
    const scale = qualityScale;
    
    // Base performance settings affected by quality scale
    const qualityMultiplier = scale / 100;
    
    return {
      // Resolution scaling
      canvasWidth: Math.floor(640 * qualityMultiplier),
      canvasHeight: Math.floor(480 * qualityMultiplier),
      
      // Effect processing intensity
      effectIntensity: Math.floor(20 + (scale * 0.8)), // 20-100
      blurRadius: Math.max(1, Math.floor((100 - scale) * 0.1)), // 1-10
      sharpenAmount: Math.floor(scale * 0.05), // 0-5
      
      // Performance optimization
      processingInterval: Math.max(1, Math.floor(10 - (scale * 0.09))), // 1-10 frames
      enhancementFrequency: Math.max(1, Math.floor(15 - (scale * 0.14))), // 1-15 frames
      
      // Memory optimization
      maxCacheSize: Math.floor(50 + (scale * 0.5)), // 50-100 items
      cleanupThreshold: Math.floor(100 + (scale * 2)), // 100-300 frames
      
      // Device-specific adjustments
      mobileMultiplier: isERMobile() ? 0.7 : 1,
      tabletMultiplier: isERTablet() ? 0.85 : 1,
    };
  }

  function setQualityScale(newScale) {
    // Clamp scale between 10-100
    qualityScale = Math.max(10, Math.min(100, parseInt(newScale) || 75));
    lastQualityChange = Date.now();
    
    // Apply quality changes immediately
    applyQualitySettings();
    
    console.log(`[WEBZONEBW] Quality scale set to ${qualityScale}%`);
  }

  function applyQualitySettings() {
    const settings = getQualitySettings();
    
    // Update canvas resolution if camera is active
    if (mediaStream && video) {
      const canvas = document.getElementById("cameraCanvas");
      if (canvas) {
        canvas.width = settings.canvasWidth;
        canvas.height = settings.canvasHeight;
      }
    }
    
    // Update performance intervals
    erPerf.enhancementInterval = settings.enhancementFrequency;
    
    // Trigger UI update
    updateQualityUI();
  }

  function updateQualityUI() {
    // Update quality scale display if it exists
    const qualityDisplay = document.getElementById("qualityScaleDisplay");
    if (qualityDisplay) {
      qualityDisplay.textContent = `${qualityScale}%`;
    }
    
    // Update performance indicators
    const perfIndicator = document.getElementById("performanceIndicator");
    if (perfIndicator) {
      const settings = getQualitySettings();
      const performanceLevel = qualityScale > 80 ? "High" : qualityScale > 50 ? "Medium" : "Low";
      perfIndicator.textContent = `Performance: ${performanceLevel}`;
      perfIndicator.className = `performance-${performanceLevel.toLowerCase()}`;
    }
  }

  function isERMobile() {
    return window.matchMedia && window.matchMedia("(max-width: 700px)").matches;
  }

  function isERTablet() {
    return (
      window.matchMedia &&
      window.matchMedia("(min-width: 701px) and (max-width: 1100px)").matches
    );
  }

  function getERProcessingMax() {
    if (isERMobile()) return erPerf.mobileMax;
    if (isERTablet()) return erPerf.tabletMax;
    return erPerf.processingMax;
  }

  function resizeProcessingCanvas(sourceW, sourceH) {
    const sw = sourceW || 640;
    const sh = sourceH || 480;
    const maxSide = getERProcessingMax();
    const scale = Math.min(1, maxSide / Math.max(sw, sh));
    const nextW = Math.max(320, Math.round(sw * scale));
    const nextH = Math.max(240, Math.round(sh * scale));

    if (canvas.width !== nextW || canvas.height !== nextH) {
      canvas.width = nextW;
      canvas.height = nextH;
    }
  }

  function setImmersiveCameraMode(active) {
    document.documentElement.classList.toggle(
      "webzonebw-er-camera-active",
      active,
    );
    if (document.body) {
      document.body.classList.toggle("webzonebw-er-camera-active", active);
    }
  }

  function isElementInViewport(el) {
    if (!el) return true;
    const rect = el.getBoundingClientRect();
    return (
      rect.top >= -rect.height &&
      rect.left >= -rect.width &&
      rect.bottom <=
        (window.innerHeight || document.documentElement.clientHeight) +
          rect.height &&
      rect.right <=
        (window.innerWidth || document.documentElement.clientWidth) + rect.width
    );
  }

  let audioContext = null;
  let isAudioPlaying = false;
  let soundNodes = [];

  // ==========================================================
  // UNIFIED FACE TRACKER — single source of truth for face detection & tracking
  // One shared pipeline, stable during head movement, multi-face safe,
  // and does NOT reset when lenses change.
  // ==========================================================
  const UnifiedFaceTracker = {
    // Live smoothed output (0..1 normalized). All shaders read faceBox.x/y/w/h.
    faceBox: { x: 0.5, y: 0.42, w: 0.32, h: 0.44 },
    // Raw target from latest detection (0..1 normalized).
    target: { x: 0.5, y: 0.42, w: 0.32, h: 0.44 },

    // All detected faces (multi-face safe). Largest = primary.
    faces: [],
    primaryIndex: 0,

    nativeFaceDetector: null,
    isDetecting: false,
    isEnabled: true,

    detectionMethod: "scanning", // "native" | "chrominance" | "center" | "scanning"
    lastDetectTime: 0,
    confidence: 0,

    // Offscreen canvas for chrominance fallback (Safari/iOS, no FaceDetector)
    analysisCanvas: null,
    analysisCtx: null,

    init() {
      if (typeof window !== "undefined" && "FaceDetector" in window) {
        try {
          this.nativeFaceDetector = new window.FaceDetector({
            maxDetectedFaces: 5,
            fastMode: true,
          });
        } catch (e) {
          this.nativeFaceDetector = null;
        }
      }
      if (typeof document !== "undefined") {
        this.analysisCanvas = document.createElement("canvas");
        this.analysisCanvas.width = 48;
        this.analysisCanvas.height = 36;
        this.analysisCtx = this.analysisCanvas.getContext("2d", {
          willReadFrequently: true,
        });
      }
    },

    // Called once per frame. Returns true if at least one face is tracked.
    update(video, now) {
      if (!this.isEnabled || isDemoMode || !video || video.readyState < 2) {
        this.smooth(0.08);
        return false;
      }

      if (!this.isDetecting && now - this.lastDetectTime > 120) {
        this.lastDetectTime = now;
        this.detect(video);
      }

      this.smooth();
      return this.faces.length > 0;
    },

    detect(video) {
      this.isDetecting = true;

      const run = async () => {
        try {
          let faces = [];

          if (this.nativeFaceDetector) {
            faces = await this.nativeFaceDetector.detect(video);
            this.detectionMethod = "native";
          } else {
            faces = this.detectChrominance(video);
            this.detectionMethod = faces.length > 0 ? "chrominance" : "scanning";
          }

          const vw = video.videoWidth || 640;
          const vh = video.videoHeight || 480;

          const normalized = faces.map((f) => {
            const b = f.boundingBox || f;
            const cx = (b.x + b.width / 2) / vw;
            const cy = (b.y + b.height / 2) / vh;
            const w = Math.max(0.1, Math.min(0.7, (b.width / vw) * 1.15));
            const h = Math.max(0.15, Math.min(0.8, (b.height / vh) * 1.25));
            return { x: cx, y: cy, w, h };
          });

          if (normalized.length > 0) {
            // Sort by area (largest = primary face)
            normalized.sort((a, b) => b.w * b.h - a.w * b.h);
            this.faces = normalized;
            this.primaryIndex = 0;

            const p = this.faces[0];
            // Account for front-camera mirroring
            p.x = isFacingUser ? 1 - p.x : p.x;

            this.target.x = p.x;
            this.target.y = p.y;
            this.target.w = p.w;
            this.target.h = p.h;
            this.confidence = 100;
            this.detectionMethod = this.detectionMethod || "native";
          } else {
            this.faces = [];
            this.target.x = 0.5;
            this.target.y = 0.42;
            this.target.w = 0.32;
            this.target.h = 0.44;
            this.confidence = 0;
            this.detectionMethod = "scanning";
          }
        } catch (e) {
          console.warn("[UnifiedFaceTracker] detection failed:", e);
          this.faces = [];
          this.confidence = 0;
          this.detectionMethod = "scanning";
        } finally {
          this.isDetecting = false;
        }
      };

      run();
    },

    detectChrominance(video) {
      if (!this.analysisCanvas || !this.analysisCtx) return [];
      try {
        this.analysisCtx.drawImage(video, 0, 0, 48, 36);
        const pixels = this.analysisCtx.getImageData(0, 0, 48, 36).data;
        let skin = 0;
        let samples = 0;
        for (let py = 4; py < 32; py += 2) {
          for (let px = 4; px < 44; px += 2) {
            const idx = (py * 48 + px) * 4;
            const r = pixels[idx];
            const g = pixels[idx + 1];
            const b = pixels[idx + 2];
            const max = Math.max(r, g, b);
            const min = Math.min(r, g, b);
            if (
              r > 70 &&
              g > 35 &&
              b > 20 &&
              r > g * 1.08 &&
              g > b * 1.05 &&
              max - min > 18
            ) {
              skin++;
            }
            samples++;
          }
        }
        const ratio = skin / Math.max(1, samples);
        if (ratio > 0.14) {
          return [{ boundingBox: { x: 0, y: 0, width: 48, height: 36 } }];
        }
      } catch (e) {
        // ignore
      }
      return [];
    },

    // Adaptive smoothing: faster when the head moves, slower when stable.
    smooth(factorOverride) {
      const dx = Math.abs(this.target.x - this.faceBox.x);
      const dy = Math.abs(this.target.y - this.faceBox.y);
      const moveSpeed = Math.min(1, (dx + dy) * 3); // 0..1 based on distance
      const smooth = factorOverride !== undefined
        ? factorOverride
        : 0.12 + moveSpeed * 0.25; // 0.12 (stable) to 0.37 (moving)

      this.faceBox.x += (this.target.x - this.faceBox.x) * smooth;
      this.faceBox.y += (this.target.y - this.faceBox.y) * smooth;
      this.faceBox.w += (this.target.w - this.faceBox.w) * (smooth * 0.85);
      this.faceBox.h += (this.target.h - this.faceBox.h) * (smooth * 0.85);
    },

    enable() {
      this.isEnabled = true;
    },

    disable() {
      this.isEnabled = false;
      this.faces = [];
      // Mutate in place so the external `faceBox` alias stays valid.
      this.faceBox.x = 0.5;
      this.faceBox.y = 0.42;
      this.faceBox.w = 0.32;
      this.faceBox.h = 0.44;
      this.target.x = 0.5;
      this.target.y = 0.42;
      this.target.w = 0.32;
      this.target.h = 0.44;
      this.confidence = 0;
      this.detectionMethod = "scanning";
    },

    // Reset detection state only — keeps faceBox intact so lens switches
    // do not cause tracking jumps or resets.
    resetDetection() {
      this.faces = [];
      this.confidence = 0;
      this.detectionMethod = "scanning";
    },
  };

  UnifiedFaceTracker.init();

  // Alias so all existing shader references to faceBox.x/y/w/h keep working.
  let faceBox = UnifiedFaceTracker.faceBox;

  // Legacy globals kept for external consumers (toggle buttons, UI, etc.)
  let nativeFaceDetector = UnifiedFaceTracker.nativeFaceDetector;
  let isDetectingFace = false;
  let isFaceDetected = false;
  let detectionMethod = "scanning";
  let lastFaceDetectTimestamp = 0;
  let faceDetectionConfidence = 0;

  let isTouchLocked = false;
  let touchLockTimeout = null;

  let activeSmartCategory = "smart";
  // "smart" | "face" | "scene" | "magazine" | "halloween" | "all"

  let currentProximity = "optimal";
  // "optimal" | "close" | "far"

  let currentLighting = "good";
  // "good" | "low" | "bright"

  // =========================================================
  // POSE / MOTION TRACKING STATE
  // Drives POSE EFFECTS: real-time body movement energy and a
  // coarse motion heatmap measured from the live camera feed
  // using frame differencing on the small analysis canvas.
  // =========================================================

  let motionEnergy = 0; // smoothed 0..1 body movement energy
  let motionGrid = []; // 6x4 coarse motion heat cells
  let prevAnalysisFrame = null;
  let lastMotionUpdate = 0;

  for (let gi = 0; gi < 24; gi++) {
    motionGrid.push(0);
  }

  function updateMotionTracking() {
    if (!analysisCtx || isDemoMode || video.readyState < 2) {
      return;
    }

    try {
      analysisCtx.drawImage(video, 0, 0, 48, 36);

      const frame = analysisCtx.getImageData(0, 0, 48, 36).data;

      if (prevAnalysisFrame) {
        let total = 0;

        for (let i = 0; i < 24; i++) {
          motionGrid[i] = 0;
        }

        for (let y = 0; y < 36; y += 1) {
          for (let x = 0; x < 48; x += 1) {
            const px = (y * 48 + x) * 4;

            const diff =
              Math.abs(frame[px] - prevAnalysisFrame[px]) +
              Math.abs(frame[px + 1] - prevAnalysisFrame[px + 1]) +
              Math.abs(frame[px + 2] - prevAnalysisFrame[px + 2]);

            if (diff > 42) {
              total += diff;

              const cell =
                Math.min(5, Math.floor(x / 8)) + Math.min(3, Math.floor(y / 9)) * 6;

              motionGrid[cell] += 1;
            }
          }
        }

        const raw = Math.min(1, total / (48 * 36 * 10));

        // Smooth so effects feel alive but do not flicker
        motionEnergy = motionEnergy * 0.72 + raw * 0.28;
      }

      prevAnalysisFrame = frame.slice(0);
    } catch (e) {
      /* frame not ready */
    }
  }

  // Check Native Browser FaceDetector API
  if (typeof window !== "undefined" && "FaceDetector" in window) {
    try {
      nativeFaceDetector = new window.FaceDetector({
        maxDetectedFaces: 1,
        fastMode: true,
      });
    } catch (e) {
      nativeFaceDetector = null;
    }
  }

  // Particles & Matrix code
  let matrixDrops = [];
  let techNodes = [];
  let particles = [];
  let bats = [];
  let ghosts = [];

  const matrixChars = "01010101XYZ0123456789ABCDEF<>{}/*+~#@$%&WEBZONEBW";

  for (let i = 0; i < 35; i++) {
    matrixDrops.push({
      x: Math.random(),
      y: Math.random(),
      speed: Math.random() * 0.015 + 0.008,
      length: Math.floor(Math.random() * 12) + 6,
    });
  }

  const techLabels = [
    "K8s",
    "Docker",
    "Linux",
    "Node.js",
    "Python",
    "Cloud",
    "CyberSec",
    "AI/ML",
    "React",
  ];

  for (let i = 0; i < techLabels.length; i++) {
    techNodes.push({
      label: techLabels[i],
      angle: (i / techLabels.length) * Math.PI * 2,

      radius: 0.28 + (i % 2) * 0.06,

      speed: (0.005 + (i % 3) * 0.002) * (i % 2 === 0 ? 1 : -1),
    });
  }

  for (let i = 0; i < 30; i++) {
    particles.push({
      x: Math.random(),
      y: Math.random(),
      size: Math.random() * 4 + 2,
      speedY: Math.random() * 1.5 + 0.5,
      speedX: (Math.random() - 0.5) * 1.2,
      alpha: Math.random() * 0.8 + 0.2,
    });
  }

  for (let i = 0; i < 6; i++) {
    bats.push({
      x: Math.random(),
      y: Math.random() * 0.6,
      speedX: (Math.random() * 2 + 1) * (Math.random() > 0.5 ? 1 : -1),

      speedY: (Math.random() - 0.5) * 1.5,

      size: Math.random() * 20 + 25,

      wingPhase: Math.random() * Math.PI * 2,
    });
  }

  for (let i = 0; i < 5; i++) {
    ghosts.push({
      x: Math.random() * 0.8 + 0.1,

      y: Math.random() * 0.8 + 0.1,

      size: Math.random() * 20 + 35,

      speedX: (Math.random() - 0.5) * 0.8,

      speedY: (Math.random() - 0.5) * 0.8,

      alpha: Math.random() * 0.5 + 0.3,

      wobble: Math.random() * Math.PI * 2,
    });
  }

  // Step Highlighting
  function setHighlightStep(stepNum) {
    document.querySelectorAll(".flow-step").forEach((step, idx) => {
      if (idx + 1 === stepNum) {
        step.classList.add("active-step");
      } else {
        step.classList.remove("active-step");
      }
    });
  }

  // Studio Mode Switcher (Camera vs Upload)
  if (modeCameraBtn && modeUploadBtn) {
    modeCameraBtn.addEventListener("click", () => {
      studioMode = "camera";

      modeCameraBtn.classList.add("active");
      modeUploadBtn.classList.remove("active");

      if (uploadDropzone) {
        uploadDropzone.style.display = "none";
      }

      if (placeholder) {
        placeholder.style.display = "flex";
      }

      canvas.style.display = "none";
      setCameraStageState("idle");
    });

    modeUploadBtn.addEventListener("click", () => {
      studioMode = "upload";

      modeUploadBtn.classList.add("active");
      modeCameraBtn.classList.remove("active");

      if (uploadDropzone) {
        uploadDropzone.style.display = "block";
      }

      stopCameraFeed();

      if (uploadedImage) {
        renderUploadedImage();
      }
    });
  }

  // Drag & Drop / File Re-upload Handler
  if (uploadDropzone && imageFileInput) {
    uploadDropzone.addEventListener("click", () => {
      imageFileInput.click();
    });

    uploadDropzone.addEventListener("dragover", (e) => {
      e.preventDefault();
      uploadDropzone.classList.add("dragover");
    });

    uploadDropzone.addEventListener("dragleave", () => {
      uploadDropzone.classList.remove("dragover");
    });

    uploadDropzone.addEventListener("drop", (e) => {
      e.preventDefault();

      uploadDropzone.classList.remove("dragover");

      if (e.dataTransfer.files && e.dataTransfer.files[0]) {
        handleUploadedFile(e.dataTransfer.files[0]);
      }
    });

    imageFileInput.addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) {
        handleUploadedFile(e.target.files[0]);
      }
    });
  }

  function handleUploadedFile(file) {
    const reader = new FileReader();

    reader.onload = (event) => {
      const img = new Image();

      img.onload = () => {
        uploadedImage = img;
        renderUploadedImage();
      };

      img.src = event.target.result;
    };

    reader.readAsDataURL(file);
  }

  function renderUploadedImage() {
    if (!uploadedImage) return;

    if (placeholder) {
      placeholder.style.display = "none";
    }
    canvas.style.display = "block";
    setCameraStageState("preview");

    // Fit image nicely into canvas
    const maxW = 900;
    const maxH = 900;

    let w = uploadedImage.width;
    let h = uploadedImage.height;

    if (w > maxW || h > maxH) {
      const ratio = Math.min(maxW / w, maxH / h);

      w = Math.round(w * ratio);
      h = Math.round(h * ratio);
    }

    canvas.width = w;
    canvas.height = h;

    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
    }

    startRenderLoop();
  }

  // Auto-HD Quality & Enhancement Toggles
  if (autoHdBtn) {
    autoHdBtn.addEventListener("click", () => {
      isAutoHdEnabled = !isAutoHdEnabled;

      autoHdBtn.classList.toggle("active", isAutoHdEnabled);
      erStoreCameraPreferences();
    });
  }

  if (denoiseBtn) {
    denoiseBtn.addEventListener("click", () => {
      isDenoiseEnabled = !isDenoiseEnabled;

      denoiseBtn.classList.toggle("active", isDenoiseEnabled);
      erStoreCameraPreferences();
    });
  }

  if (studioLightBtn) {
    studioLightBtn.addEventListener("click", () => {
      isStudioLightEnabled = !isStudioLightEnabled;

      studioLightBtn.classList.toggle("active", isStudioLightEnabled);
      erStoreCameraPreferences();
    });
  }

  // Category Tabs (legacy .category-tab-btn removed — handled by catPills below)

  // Magazine Template Switcher
  if (magItemBtns.length > 0) {
    magItemBtns.forEach((btn) => {
      btn.addEventListener("click", () => {
        magItemBtns.forEach((b) => b.classList.remove("active"));

        btn.classList.add("active");

        activeMagazine = btn.dataset.mag;
      });
    });
  }

  // Face HUD Toggle
  if (faceHudToggle) {
    faceHudToggle.addEventListener("click", () => {
      showFaceHud = !showFaceHud;

      faceHudToggle.classList.toggle("active", showFaceHud);

      faceHudToggle.innerHTML = showFaceHud
        ? '<span aria-hidden="true">🎯</span> Face Recognition HUD: ON'
        : '<span aria-hidden="true">🎯</span> Face Recognition HUD: OFF';
    });
  }

  // Quick Actions & Drawer Elements
  const quickWebzoneBtn = document.getElementById("quickWebzoneBtn");

  const toggleDrawerBtn = document.getElementById("toggleDrawerBtn");

  const effectsHiddenDrawer = document.getElementById("effectsHiddenDrawer");

  const drawerArrowIcon = document.getElementById("drawerArrowIcon");

  const touchSlideController = document.getElementById("touchSlideController");

  const slidePrevBtn = document.getElementById("slidePrevBtn");

  const slideNextBtn = document.getElementById("slideNextBtn");

  const slideActivePill = document.getElementById("slideActivePill");

  const slideCurrentInfo = document.getElementById("slideCurrentInfo");

  const cameraViewport = document.getElementById("cameraViewport");
  const cameraStageStartBtn = document.getElementById("cameraStageStartBtn");
  const cameraStageDemoBtn = document.getElementById("cameraStageDemoBtn");

  function setCameraStageState(state) {
    if (cameraViewport) {
      cameraViewport.dataset.cameraStage = state;
    }
  }

  if (cameraStageStartBtn) {
    cameraStageStartBtn.addEventListener("click", async () => {
      await startCamera();
    });
  }
  if (cameraStageDemoBtn) {
    cameraStageDemoBtn.addEventListener("click", startDemoMode);
  }
  if (testModeBtn) {
    testModeBtn.addEventListener("click", startDemoMode);
  }

  const canvasSwipeToast = document.getElementById("canvasSwipeToast");

  const canvasSwipeIcon = document.getElementById("canvasSwipeIcon");

  const canvasSwipeText = document.getElementById("canvasSwipeText");

  // Random Filter Button
  const randomFilterBtn = document.getElementById("randomFilterBtn");

  // Comprehensive catalog of all WebZoneBW
  // & Realistic AR effects with category and target metadata
  const allFilterConfigs = [
    // Face ER portrait lenses (verified working)
    {
      id: "sunglasses",
      name: "Aviators",
      icon: "🕶️",
      category: "face",
      target: "face",
      desc: "Ray-Ban aviator sunglasses with reflective lens shimmer",
    },

    {
      id: "halo",
      name: "Angel Halo",
      icon: "👑",
      isPremium: true,
      category: "face",
      target: "face",
      desc: "Floating neon gold angelic halo with sacred geometry",
    },

    {
      id: "goldenhour",
      name: "Golden Hour",
      icon: "🌟",
      category: "face",
      target: "face",
      desc: "Warm California sunset rim light and golden skin glow",
    },

    {
      id: "cartoon",
      name: "Anime Cel",
      icon: "🎨",
      category: "face",
      target: "face",
      desc: "High-contrast comic outline with vibrant cel shading",
    },

    // 🍫 HERSHEY MOVIE LAUNCH — promotional face lenses
    {
      id: "hershey",
      name: "HERSHEY",
      icon: "🍫",
      category: "face",
      target: "face",
      desc: "HERSHEY Movie Launch — soft warm chocolate glow",
    },

    {
      id: "hershey-dark",
      name: "HERSHEY DARK",
      icon: "🍫",
      category: "face",
      target: "face",
      desc: "HERSHEY Movie Launch — deep cocoa cinematic finish",
    },

    {
      id: "hershey-caramel",
      name: "HERSHEY CARAMEL",
      icon: "🍯",
      category: "face",
      target: "face",
      desc: "HERSHEY Movie Launch — golden caramel glow",
    },

    // 🌍 SCENE & ATMOSPHERIC SHADERS (verified working)
    {
      id: "noir",
      name: "Leica Noir",
      icon: "🖤",
      category: "scene",
      target: "scene",
      desc: "High-contrast silver gelatin black-and-white 35mm film",
    },

    {
      id: "vintage90s",
      name: "Retro 90s",
      icon: "🎞️",
      category: "scene",
      target: "scene",
      desc: "Warm Kodak Portra analog grain with soft vignette",
    },

    {
      id: "cinematic",
      name: "35mm Film",
      icon: "🎬",
      category: "scene",
      target: "scene",
      desc: "Anamorphic widescreen teal & orange color grade",
    },

    {
      id: "volcanic-lava",
      name: "Volcanic Lava",
      icon: "🌋",
      category: "scene",
      target: "scene",
      desc: "Warm lava color grade with drifting ember sparks and heat shimmer",
    },

    {
      id: "glitch",
      name: "Glitch FX",
      icon: "⚡",
      category: "scene",
      target: "scene",
      desc: "RGB channel chromatic aberration and scanline shifts",
    },

    {
      id: "space",
      name: "Deep Space",
      icon: "🚀",
      category: "scene",
      target: "scene",
      desc: "Starlight nebula cosmic aura with drifting stardust",
    },

    // 🦴 POSE EFFECTS — live camera pose/motion reactive
    {
      id: "ghost-pose",
      name: "Ghost Pose",
      icon: "👻",
      category: "pose",
      target: "pose",
      desc: "Spectral aura that flares with your real-time body movement",
    },

    {
      id: "pose-frame",
      name: "Pose Align",
      icon: "🧭",
      category: "pose",
      target: "pose",
      desc: "Live pose/frame alignment guides with face anchor and level meter",
    },

    {
      id: "pumpkin-pose",
      name: "Pumpkin Pose",
      icon: "🎃",
      category: "pose",
      target: "pose",
      desc: "Halloween jack-o-lantern energy that bursts on body movement",
    },

    {
      id: "witch-ritual",
      name: "Witch Ritual",
      icon: "🪄",
      isPremium: true,
      category: "pose",
      target: "pose",
      desc: "Halloween magic circle that charges with your pose energy",
    },

    // 🌌 VR EFFECTS — immersive environments over live camera
    {
      id: "vr-nebula",
      name: "VR Nebula",
      icon: "🪐",
      category: "vr",
      target: "scene",
      desc: "Immersive VR nebula environment with parallax starfield",
    },

    {
      id: "haunted-forest",
      name: "Haunted Forest",
      icon: "🌲",
      isPremium: true,
      category: "vr",
      target: "scene",
      desc: "Immersive foggy Halloween forest environment with floating spirits",
    },

    {
      id: "vr-cyberdeck",
      name: "VR Cyberdeck",
      icon: "🖥️",
      isPremium: true,
      category: "vr",
      target: "scene",
      desc: "Full VR headset HUD environment with live telemetry grid",
    },

    {
      id: "vr-mansion",
      name: "VR Haunted Manor",
      icon: "🏚️",
      isPremium: true,
      category: "vr",
      target: "scene",
      desc: "Halloween VR haunted manor environment with drifting phantoms",
    },

    // 👻 GHOST EFFECTS — Spectral transformations
    {
      id: "ghost-aura",
      name: "Ghost Aura",
      icon: "👻",
      category: "ghost",
      target: "face",
      desc: "Translucent spectral aura with ethereal glow",
    },
    {
      id: "spirit-possess",
      name: "Spirit Possession",
      icon: "👻",
      category: "ghost",
      target: "face",
      desc: "Possessed ghost face with glowing eyes",
    },
    {
      id: "phantom-veil",
      name: "Phantom Veil",
      icon: "👻",
      category: "ghost",
      target: "face",
      desc: "Mysterious phantom mist around face",
    },

    // 👹 MONSTER EFFECTS — Creature transformations
    {
      id: "monster-fangs",
      name: "Monster Fangs",
      icon: "👹",
      category: "monster",
      target: "face",
      desc: "Sharp monster fangs and beastly features",
    },
    {
      id: "beast-roar",
      name: "Beast Roar",
      icon: "👹",
      category: "monster",
      target: "face",
      desc: "Ferocious beast face with angry expression",
    },
    {
      id: "creature-horns",
      name: "Creature Horns",
      icon: "👹",
      category: "monster",
      target: "face",
      desc: "Dark creature horns and demonic features",
    },

    // 🧟 ZOMBIE EFFECTS — Undead transformations
    {
      id: "zombie-virus",
      name: "Zombie Virus",
      icon: "🧟",
      category: "zombie",
      target: "face",
      desc: "Zombie virus infection with rotting skin",
    },
    {
      id: "undead-plague",
      name: "Undead Plague",
      icon: "🧟",
      category: "zombie",
      target: "face",
      desc: "Undead plague victim with decaying features",
    },
    {
      id: "walking-dead",
      name: "Walking Dead",
      icon: "🧟",
      category: "zombie",
      target: "face",
      desc: "Zombie apocalypse survivor look",
    },

    // 🔮 WITCH EFFECTS — Magical transformations
    {
      id: "witch-curse",
      name: "Witch Curse",
      icon: "🔮",
      category: "witch",
      target: "face",
      desc: "Dark witch curse with glowing eyes",
    },
    {
      id: "spell-caster",
      name: "Spell Caster",
      icon: "🔮",
      category: "witch",
      target: "face",
      desc: "Powerful witch casting dark magic",
    },
    {
      id: "potion-master",
      name: "Potion Master",
      icon: "🔮",
      category: "witch",
      target: "face",
      desc: "Witch brewing mysterious potions",
    },

    // 🎃 PUMPKIN EFFECTS — Halloween jack-o-lantern
    {
      id: "pumpkin-face",
      name: "Pumpkin Face",
      icon: "🎃",
      category: "pumpkin",
      target: "face",
      desc: "Classic jack-o-lantern pumpkin face",
    },
    {
      id: "carved-pumpkin",
      name: "Carved Pumpkin",
      icon: "🎃",
      category: "pumpkin",
      target: "face",
      desc: "Intricately carved pumpkin features",
    },
    {
      id: "pumpkin-king",
      name: "Pumpkin King",
      icon: "🎃",
      category: "pumpkin",
      target: "face",
      desc: "Regal pumpkin king with crown",
    },

    // 💀 SKULL EFFECTS — Death and bone transformations
    {
      id: "skull-face",
      name: "Skull Face",
      icon: "💀",
      category: "skull",
      target: "face",
      desc: "Human skull transformation",
    },
    {
      id: "death-mask",
      name: "Death Mask",
      icon: "💀",
      category: "skull",
      target: "face",
      desc: "Ancient death mask with bone details",
    },
    {
      id: "reaper-essence",
      name: "Reaper Essence",
      icon: "💀",
      category: "skull",
      target: "face",
      desc: "Grim reaper spectral essence",
    },

    // 😈 DEVIL EFFECTS — Demonic transformations
    {
      id: "devil-horns",
      name: "Devil Horns",
      icon: "😈",
      category: "devil",
      target: "face",
      desc: "Sharp devil horns and red eyes",
    },
    {
      id: "demon-possession",
      name: "Demon Possession",
      icon: "😈",
      category: "devil",
      target: "face",
      desc: "Full demon possession transformation",
    },
    {
      id: "hellfire-eyes",
      name: "Hellfire Eyes",
      icon: "😈",
      category: "devil",
      target: "face",
      desc: "Burning hellfire eyes and dark aura",
    },

    // 🎬 CINEMA EFFECTS — Professional horror cinematography
    {
      id: "horror-movie",
      name: "Horror Movie",
      icon: "🎬",
      category: "cinema",
      target: "scene",
      desc: "Classic horror movie color grading",
    },
    {
      id: "slasher-flick",
      name: "Slasher Flick",
      icon: "🎬",
      category: "cinema",
      target: "scene",
      desc: "80s slasher film visual style",
    },
    {
      id: "psychological-horror",
      name: "Psychological Horror",
      icon: "🎬",
      category: "cinema",
      target: "scene",
      desc: "Dark psychological thriller atmosphere",
    },

    // ⚡ EXPERIMENTAL EFFECTS — Advanced visual effects
    {
      id: "quantum-horror",
      name: "Quantum Horror",
      icon: "⚡",
      category: "experimental",
      target: "scene",
      desc: "Reality-bending quantum horror effects",
    },
    {
      id: "dimensional-rip",
      name: "Dimensional Rip",
      icon: "⚡",
      category: "experimental",
      target: "scene",
      desc: "Tear in reality with visual distortion",
    },
    {
      id: "void-exposure",
      name: "Void Exposure",
      icon: "⚡",
      category: "experimental",
      target: "scene",
      desc: "Cosmic void exposure with energy bursts",
    },

    // 🎃 HORROR FACE EFFECTS — Premium horror transformations
    {
      id: "neon-horror",
      name: "Neon Horror",
      icon: "💀",
      isPremium: true,
      category: "horror",
      target: "face",
      desc: "Combined face transformation and haunting neon scene",
    },
    {
      id: "vampire-curse",
      name: "Vampire Curse",
      icon: "🧛",
      isPremium: true,
      category: "horror",
      target: "face",
      desc: "Vampire transformation with fangs and pale skin",
    },
    {
      id: "werewolf-transformation",
      name: "Werewolf Transformation",
      icon: "🐺",
      isPremium: true,
      category: "horror",
      target: "face",
      desc: "Werewolf transformation during full moon",
      },

      // 👶 MOTHER CARE FREE FILTERS
      {
        id: "mother_care",
        name: "Mother Care",
        icon: "👶",
        category: "face",
        target: "forehead",
        desc: "Polished maternal care effect around forehead/upper-face",
        isPremium: false,
      },

      // 🌟 ENHANCED SMART ENVIRONMENTS
      {
        id: "auto-detect",
        name: "Auto Detect",
        icon: "🤖",
        category: "smart",
        target: "scene",
        desc: "AI automatically detects your environment and applies optimal background effects",
        isPremium: false,
        features: ["environmental_analysis", "auto_background_selection", "adaptive_lighting"]
      },

      {
        id: "portrait-studio",
        name: "Portrait Studio",
        icon: "📸",
        category: "smart",
        target: "scene",
        desc: "Professional portrait studio with perfect lighting and background blur",
        isPremium: false,
        features: ["depth_blur", "studio_lighting", "color_grading", "auto_retouch"]
      },

      {
        id: "cinematic-mode",
        name: "Cinematic Mode",
        icon: "🎬",
        category: "smart",
        target: "scene",
        desc: "Cinematic background effects with depth and atmosphere",
        isPremium: false,
        features: ["depth_mapping", "atmospheric_effects", "color_grading", "motion_blur"]
      },

      // 🌍 ENHANCED BACKGROUND ENVIRONMENTS
      {
        id: "enchanted-forest",
        name: "Enchanted Forest",
        icon: "🌲",
        category: "background",
        target: "scene",
        desc: "Mystical forest with floating particles and magical atmosphere",
        isPremium: false,
        features: ["particle_system", "ambient_light", "depth_fog", "color_tint"]
      },

      {
        id: "tropical-beach",
        name: "Tropical Beach",
        icon: "🏖️",
        category: "background",
        target: "scene",
        desc: "Paradise beach with crystal clear water and sunset sky",
        isPremium: false,
        features: ["water_reflection", "sky_gradient", "sand_texture", "palm_silhouettes"]
      },

      {
        id: "cyberpunk-city",
        name: "Cyberpunk City",
        icon: "🌃",
        category: "background",
        target: "scene",
        desc: "Neon-lit futuristic city with rain and holographic elements",
        isPremium: false,
        features: ["neon_lights", "rain_effect", "holograms", "grid_overlay"]
      },

      {
        id: "cosmic-nebula",
        name: "Cosmic Nebula",
        icon: "🌌",
        category: "background",
        target: "scene",
        desc: "Space nebula with stars, galaxies, and cosmic dust",
        isPremium: false,
        features: ["star_field", "nebula_clouds", "cosmic_dust", "twinkling_stars"]
      },

      // 🎨 ADVANCED CAMERA EFFECTS
      {
        id: "bokeh-blur",
        name: "Bokeh Blur",
        icon: "✨",
        category: "camera",
        target: "scene",
        desc: "Professional camera bokeh effect with depth of field",
        isPremium: false,
        features: ["depth_mapping", "blur_intensity", "shape_selection"]
      },

      {
        id: "cinematic-lighting",
        name: "Cinematic Lighting",
        icon: "💡",
        category: "camera",
        target: "scene",
        desc: "Professional cinematic lighting effects",
        isPremium: false,
        features: ["three_point_lighting", "rim_light", "key_light", "fill_light"]
      },

      {
        id: "auto-enhance",
        name: "Auto Enhance",
        icon: "🔧",
        category: "camera",
        target: "scene",
        desc: "AI-powered automatic enhancement of video quality",
        isPremium: false,
        features: ["auto_color_correction", "auto_contrast", "auto_sharpen", "auto_noise_reduction"]
      },

      {
        id: "glitch-art",
        name: "Glitch Art",
        icon: "⚡",
        category: "camera",
        target: "scene",
        desc: "Digital glitch and cyberpunk effects",
        isPremium: false,
        features: ["rgb_split", "scanlines", "pixelation", "data_mosh"]
      },

      // 💎 PREMIUM ENVIRONMENTS
      {
        id: "luxury-studio",
        name: "Luxury Studio",
        icon: "💎",
        category: "premium",
        target: "scene",
        desc: "High-end photography studio with professional lighting",
        isPremium: true,
        features: ["professional_lighting", "high_resolution", "depth_blur", "color_grading"]
      },

      {
        id: "exotic-location",
        name: "Exotic Location",
        icon: "🏝️",
        category: "premium",
        target: "scene",
        desc: "Exotic travel destinations with perfect lighting",
        isPremium: true,
        features: ["professional_photography", "high_quality", "authentic_locations"]
      },

      {
        id: "watercolor-art",
        name: "Watercolor Art",
        icon: "🎨",
        category: "premium",
        target: "scene",
        desc: "Artistic watercolor painting backgrounds",
        isPremium: true,
        features: ["artistic_style", "hand_drawn", "creative_effects"]
      }
    ];

  // ==========================================================
  // LENS INTELLIGENCE STATE — additive, backward-compatible
  // Favourites, recently used, and per-lens intensity.
  // Stored in localStorage so they persist across sessions.
  // ==========================================================
  const ER_LENS_STORAGE_KEY = "wzb_er_lens_intel_v1";

  const erLensIntel = {
    favourites: new Set(),
    recentlyUsed: [],
    intensity: new Map(), // filterId -> 0..100
    maxRecent: 8,

    load() {
      try {
        const raw = localStorage.getItem(ER_LENS_STORAGE_KEY);
        if (!raw) return;
        const parsed = JSON.parse(raw);
        if (parsed.favourites && Array.isArray(parsed.favourites)) {
          parsed.favourites.forEach((id) => this.favourites.add(id));
        }
        if (Array.isArray(parsed.recentlyUsed)) {
          this.recentlyUsed = parsed.recentlyUsed.slice(0, this.maxRecent);
        }
        if (parsed.intensity && typeof parsed.intensity === "object") {
          Object.entries(parsed.intensity).forEach(([k, v]) => {
            this.intensity.set(k, Number(v) || 75);
          });
        }
      } catch (e) {
        // ignore corrupt storage
      }
    },

    save() {
      try {
        localStorage.setItem(ER_LENS_STORAGE_KEY, JSON.stringify({
          favourites: Array.from(this.favourites),
          recentlyUsed: this.recentlyUsed.slice(0, this.maxRecent),
          intensity: Object.fromEntries(this.intensity),
        }));
      } catch (e) {
        // storage unavailable
      }
    },

    isFavourite(filterId) {
      return this.favourites.has(filterId);
    },

    toggleFavourite(filterId) {
      if (this.favourites.has(filterId)) {
        this.favourites.delete(filterId);
        this.save();
        return false;
      }
      this.favourites.add(filterId);
      this.save();
      return true;
    },

    markRecent(filterId) {
      if (!filterId) return;
      this.recentlyUsed = this.recentlyUsed.filter((id) => id !== filterId);
      this.recentlyUsed.unshift(filterId);
      if (this.recentlyUsed.length > this.maxRecent) {
        this.recentlyUsed.length = this.maxRecent;
      }
      this.save();
    },

    getIntensity(filterId) {
      if (!filterId) return 75;
      return this.intensity.get(filterId) ?? 75;
    },

    setIntensity(filterId, value) {
      if (!filterId) return;
      const clamped = Math.max(0, Math.min(100, Number(value) || 75));
      this.intensity.set(filterId, clamped);
      this.save();
    },
  };

  erLensIntel.load();

  // Expose globally so other studio modules can read/write lens intensity/favourites
  window.ER_LENS_INTEL = erLensIntel;

  /*
   * IMPORTANT:
   * snapLensTrack was already declared near the top of this
   * function. Do NOT redeclare it here.
   */

  // ==========================================================
  // SMART EFFECT → ENVIRONMENT ENGINE (v3)
  // Each filter resolves to: environment + frame + lighting +
  // atmosphere + animation preset. The environment layer is
  // rendered UNDER the effect, the frame layer OVER it, so the
  // filter belongs to the scene instead of a flat backdrop.
  // ==========================================================

  const ER_ENVIRONMENTS = {
    studio:    { label: "Studio Portrait",  palette: ["246,182,215", "253,224,71", "255,255,255"], fog: 0,   glow: "rgba(251,191,36,0.10)", frame: "soft",    light: "warm-top" },
    portrait:  { label: "Cinematic Portrait", palette: ["251,146,60", "56,189,248"], fog: 0.05, glow: "rgba(147,51,234,0.10)", frame: "soft",   light: "three-point" },
    forest:    { label: "Haunted Forest",   palette: ["163,230,53", "226,232,240"], fog: 0.35, glow: "rgba(34,197,94,0.10)", frame: "organic", light: "moon-top" },
    moonlight: { label: "Moonlit Woods",    palette: ["226,232,240", "196,181,253"], fog: 0.30, glow: "rgba(196,181,253,0.14)", frame: "organic", light: "moon-top" },
    cemetery:  { label: "Ruined Cemetery",  palette: ["148,163,184", "107,114,128"], fog: 0.45, glow: "rgba(15,23,42,0.28)", frame: "organic", light: "cold-dim" },
    ghost:     { label: "Spectral Night",   palette: ["224,242,254", "165,180,252"], fog: 0.40, glow: "rgba(199,210,254,0.16)", frame: "soft",    light: "cold-bloom" },
    ruins:     { label: "Monster Ruins",    palette: ["120,113,108", "87,83,78"], fog: 0.40, glow: "rgba(0,0,0,0.30)", frame: "organic", light: "strong-shadow" },
    witch:     { label: "Witch Moonlight",  palette: ["192,132,252", "74,222,128", "226,232,240"], fog: 0.32, glow: "rgba(147,51,234,0.16)", frame: "organic", light: "magic-glow" },
    hellfire:  { label: "Hellfire Depths",  palette: ["239,68,68", "251,146,60"], fog: 0.22, glow: "rgba(239,68,68,0.16)", frame: "ember",  light: "ember-under" },
    neon:      { label: "Neon Cyber City",  palette: ["34,211,238", "236,72,153"], fog: 0.18, glow: "rgba(6,182,212,0.14)", frame: "neon",   light: "neon-scan" },
    fantasy:   { label: "Magical Glow",     palette: ["244,114,182", "250,204,21", "255,255,255"], fog: 0.12, glow: "rgba(244,114,182,0.12)", frame: "soft", light: "bloom" },
    cinema:    { label: "35mm Location",    palette: ["15,118,110", "249,115,22"], fog: 0.08, glow: "rgba(15,23,42,0.22)", frame: "letterbox", light: "anamorphic" },
    glitch:    { label: "Digital Wasteland", palette: ["239,68,68", "6,182,212"], fog: 0.10, glow: "rgba(6,182,212,0.12)", frame: "tech",   light: "strobe" },
    nebula:    { label: "Deep Nebula",      palette: ["147,51,234", "59,130,246", "226,232,240"], fog: 0.10, glow: "rgba(147,51,234,0.16)", frame: "tech", light: "starfield" },
    void:      { label: "Surreal Void",     palette: ["168,85,247", "6,182,212"], fog: 0.20, glow: "rgba(88,28,135,0.22)", frame: "tech",   light: "quantum" },
    patch:     { label: "Pumpkin Patch",    palette: ["249,115,22", "250,204,21"], fog: 0.15, glow: "rgba(249,115,22,0.14)", frame: "ember",  light: "lantern" },
    cyber:     { label: "VR Cyberdeck Grid", palette: ["34,211,238", "103,232,249"], fog: 0.06, glow: "rgba(34,211,238,0.12)", frame: "tech",  light: "holo-grid" },
    manor:     { label: "Haunted Manor",    palette: ["67,56,81", "148,163,184"], fog: 0.35, glow: "rgba(30,27,75,0.30)", frame: "organic", light: "storm-light" }
  };

  /* filter id → environment id (per-effect smart mapping) */
  const EFFECT_ENVIRONMENT_MAP = {
    // Smart
    "auto-detect": "portrait", "portrait-studio": "studio", "cinematic-mode": "cinema",
    // Face
    sunglasses: "studio", halo: "fantasy", goldenhour: "portrait", cartoon: "studio", "mother_care": "portrait",
    hershey: "studio", "hershey-milk": "portrait", "hershey-dark": "cinema", "hershey-caramel": "portrait",
    // Scene
    noir: "cinema", vintage90s: "portrait", cinematic: "cinema", "volcanic-lava": "hellfire", glitch: "glitch",
    space: "nebula", cyberpunk: "neon",
    // Pose
    "ghost-pose": "ghost", "pose-frame": "studio", "pumpkin-pose": "patch", "witch-ritual": "witch",
    // VR
    "vr-nebula": "nebula", "haunted-forest": "forest", "vr-cyberdeck": "cyber", "vr-mansion": "manor",
    // Ghost / Monster / Zombie / Witch / Devil / Skull
    "ghost-aura": "ghost", "spirit-possess": "ghost", "phantom-veil": "ghost",
    "monster-fangs": "ruins", "beast-roar": "ruins", "creature-horns": "ruins",
    "zombie-virus": "cemetery", "undead-plague": "cemetery", "walking-dead": "cemetery",
    "witch-curse": "moonlight", "spell-caster": "witch", "potion-master": "witch",
    "pumpkin-face": "patch", "carved-pumpkin": "patch", "pumpkin-king": "patch",
    "skull-face": "cemetery", "death-mask": "cemetery", "reaper-essence": "ghost",
    "devil-horns": "hellfire", "demon-possession": "hellfire", "hellfire-eyes": "hellfire",
    // Cinema
    "horror-movie": "cinema", "slasher-flick": "cinema", "psychological-horror": "manor",
    // Experimental
    "quantum-horror": "void", "dimensional-rip": "void", "void-exposure": "void",
    // Premium horror
    "neon-horror": "neon", "vampire-curse": "cemetery", "werewolf-transformation": "moonlight"
  };

  /* category → environment fallback (used when id has no explicit map) */
  const ER_CATEGORY_ENV = {
    smart: "studio", face: "studio", pose: "portrait", scene: "cinema", vr: "nebula",
    ghost: "ghost", monster: "ruins", zombie: "cemetery", witch: "witch",
    pumpkin: "patch", skull: "cemetery", devil: "hellfire", cinema: "cinema",
    experimental: "void", horror: "ruins", background: "portrait", camera: "portrait",
    premium: "nebula"
  };

  function resolveEffectEnvironment(filterId, category) {
    return (
      EFFECT_ENVIRONMENT_MAP[filterId] ||
      ER_CATEGORY_ENV[category] ||
      "portrait"
    );
  }

  // ---------- Studio state (shared with the render pipeline) ----------

  let studioState = {
    effectEnabled: true,     // Face/Pose filter ON/OFF
    animationEnabled: true,  // animation ON/OFF (freezes fx time)
    backgroundEnabled: true, // environment layers ON/OFF
    strength: 1.0,           // 0 → 1, scales env/atmosphere/effect intensity
    selectedFilter: "cartoon",
    faceTrackingEnabled: true,
    studioLightEnabled: true,
    autoHdEnabled: true,
    denoiseEnabled: true,
    cameraFacingUser: true
  };

  function erLoadStudioState() {
    try {
      const saved = JSON.parse(localStorage.getItem("webzonebw-er-studio-state") || "null");
      if (saved && typeof saved === "object") {
        studioState.effectEnabled = saved.effectEnabled !== false;
        studioState.animationEnabled = saved.animationEnabled !== false;
        studioState.backgroundEnabled = saved.backgroundEnabled !== false;
        const savedStrength = Number(saved.strength);
        if (Number.isFinite(savedStrength)) {
          studioState.strength = Math.max(0, Math.min(1, savedStrength));
        }
        studioState.selectedFilter = typeof saved.selectedFilter === "string" ? saved.selectedFilter : "cartoon";
        studioState.faceTrackingEnabled = saved.faceTrackingEnabled !== false;
        studioState.studioLightEnabled = saved.studioLightEnabled !== false;
        studioState.autoHdEnabled = saved.autoHdEnabled !== false;
        studioState.denoiseEnabled = saved.denoiseEnabled !== false;
        studioState.cameraFacingUser = saved.cameraFacingUser !== false;
      }
    } catch (e) { /* storage unavailable */ }
  }

  function erSaveStudioState() {
    try {
      localStorage.setItem("webzonebw-er-studio-state", JSON.stringify(studioState));
    } catch (e) { /* storage unavailable */ }
  }

  function erStoreCameraPreferences() {
    studioState.faceTrackingEnabled = isFaceTrackingEnabled;
    studioState.studioLightEnabled = isStudioLightEnabled;
    studioState.autoHdEnabled = isAutoHdEnabled;
    studioState.denoiseEnabled = isDenoiseEnabled;
    studioState.cameraFacingUser = isFacingUser;
    erSaveStudioState();
  }

  function erSetStrength(v) {
    studioState.strength = Math.max(0, Math.min(1, Number(v) || 0));
    erSaveStudioState();
  }

  // ---------- Active environment runtime + clean switching ----------

  const ERActiveEnvironment = {
    id: null,
    label: null,
    startedAt: 0
  };

  /* Stop + fully remove the previous environment (fog, particles,
   * lighting, overlays, frames). All env layers are procedural &
   * stateless, so teardown clears runtime flags and marks the
   * canvas layer clean — no leftovers survive a switch. */
  function teardownStudioEnvironment() {
    ERActiveEnvironment.id = null;
    ERActiveEnvironment.label = null;
    ERActiveEnvironment.startedAt = 0;
  }

  function applyEffectEnvironment(filterName) {
    const config = allFilterConfigs.find((c) => c.id === filterName);
    const envId = resolveEffectEnvironment(
      filterName,
      config ? config.category : "scene"
    );
    const env = ER_ENVIRONMENTS[envId] || ER_ENVIRONMENTS.portrait;

    if (ERActiveEnvironment.id !== envId) {
      teardownStudioEnvironment();          // ← clean switch: no zombies, fog, frames left
      ERActiveEnvironment.id = envId;
      ERActiveEnvironment.label = env.label;
      ERActiveEnvironment.startedAt = performance.now();
    }

    return ERActiveEnvironment;
  }

  /* Reused offscreen layer for strength-scaled effect compositing.
   * Single instance — created once, resized with the main canvas,
   * never re-allocated per frame (no leak / no GC churn). */
  let erFxLayer = null;
  let erFxCtx = null;

  function erEnsureFxLayer(w, h) {
    if (!erFxLayer) {
      erFxLayer = document.createElement("canvas");
      erFxCtx = erFxLayer.getContext("2d", { willReadFrequently: true });
    }
    if (erFxLayer.width !== w || erFxLayer.height !== h) {
      erFxLayer.width = w;
      erFxLayer.height = h;
    }
    return erFxCtx;
  }

  /* Draw the effect pass into the offscreen layer, then blend it
   * back at `strength` alpha — the slider scales the EFFECT itself
   * (0% = pure camera/environment, 100% = full effect). */
  function erApplyStrengthScaledEffect(w, h, erFxTime) {
    const fctx = erEnsureFxLayer(w, h);
    fctx.setTransform(1, 0, 0, 1, 0, 0);
    fctx.clearRect(0, 0, w, h);
    fctx.drawImage(canvas, 0, 0, w, h);
    applyArtThemeShader(fctx, w, h, currentFilter, erFxTime);

    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = Math.max(0, Math.min(1, studioState.strength));
    ctx.drawImage(erFxLayer, 0, 0, w, h);
    ctx.restore();
  }

  // ---------- deterministic pseudo-random helper (stateless particles) ----------
  function erRand(seed) {
    const x = Math.sin(seed * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  // ==========================================================
  // ENVIRONMENT LAYER (rendered UNDER the effect)
  // ==========================================================

  function erDrawEnvironmentBackdrop(ctx, w, h, t, env) {
    const s = studioState.strength;
    if (s <= 0) return;

    // Base scene grading — every env has its own colour identity
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    switch (ERActiveEnvironment.id) {
      case "forest":
        grad.addColorStop(0, "rgba(2,10,6," + 0.42 * s + ")");
        grad.addColorStop(1, "rgba(1,5,3," + 0.72 * s + ")");
        break;
      case "moonlight":
        grad.addColorStop(0, "rgba(8,12,30," + 0.40 * s + ")");
        grad.addColorStop(1, "rgba(4,8,20," + 0.68 * s + ")");
        break;
      case "cemetery":
        grad.addColorStop(0, "rgba(6,8,10," + 0.45 * s + ")");
        grad.addColorStop(1, "rgba(2,3,5," + 0.75 * s + ")");
        break;
      case "ghost":
        grad.addColorStop(0, "rgba(12,18,40," + 0.38 * s + ")");
        grad.addColorStop(1, "rgba(6,10,24," + 0.65 * s + ")");
        break;
      case "ruins":
        grad.addColorStop(0, "rgba(10,9,8," + 0.46 * s + ")");
        grad.addColorStop(1, "rgba(3,3,3," + 0.76 * s + ")");
        break;
      case "witch":
        grad.addColorStop(0, "rgba(20,8,34," + 0.40 * s + ")");
        grad.addColorStop(1, "rgba(8,4,16," + 0.66 * s + ")");
        break;
      case "hellfire":
        grad.addColorStop(0, "rgba(30,6,4," + 0.40 * s + ")");
        grad.addColorStop(1, "rgba(10,2,2," + 0.70 * s + ")");
        break;
      case "neon":
        grad.addColorStop(0, "rgba(4,14,22," + 0.36 * s + ")");
        grad.addColorStop(1, "rgba(10,4,18," + 0.60 * s + ")");
        break;
      case "fantasy":
        grad.addColorStop(0, "rgba(30,12,26," + 0.28 * s + ")");
        grad.addColorStop(1, "rgba(14,6,14," + 0.48 * s + ")");
        break;
      case "cinema":
        grad.addColorStop(0, "rgba(8,20,24," + 0.30 * s + ")");
        grad.addColorStop(1, "rgba(4,8,14," + 0.52 * s + ")");
        break;
      case "glitch":
        grad.addColorStop(0, "rgba(6,10,14," + 0.30 * s + ")");
        grad.addColorStop(1, "rgba(2,4,8," + 0.55 * s + ")");
        break;
      case "nebula":
        grad.addColorStop(0, "rgba(10,6,30," + 0.40 * s + ")");
        grad.addColorStop(1, "rgba(2,3,12," + 0.66 * s + ")");
        break;
      case "void":
        grad.addColorStop(0, "rgba(12,4,24," + 0.44 * s + ")");
        grad.addColorStop(1, "rgba(2,2,8," + 0.70 * s + ")");
        break;
      case "patch":
        grad.addColorStop(0, "rgba(28,14,4," + 0.30 * s + ")");
        grad.addColorStop(1, "rgba(12,6,2," + 0.55 * s + ")");
        break;
      case "cyber":
        grad.addColorStop(0, "rgba(2,12,18," + 0.34 * s + ")");
        grad.addColorStop(1, "rgba(2,6,12," + 0.58 * s + ")");
        break;
      case "manor":
        grad.addColorStop(0, "rgba(14,10,26," + 0.42 * s + ")");
        grad.addColorStop(1, "rgba(4,4,10," + 0.68 * s + ")");
        break;
      case "studio":
      case "portrait":
      default:
        grad.addColorStop(0, "rgba(255,255,255,0)");
        grad.addColorStop(1, "rgba(10,10,16," + 0.20 * s + ")");
        break;
    }
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Scenic silhouettes / structures per environment
    ctx.save();
    if (ERActiveEnvironment.id === "forest" || ERActiveEnvironment.id === "moonlight") {
      // Parallax dead trees
      for (let i = 0; i < 6; i++) {
        const bx = erRand(i * 3.7) * w;
        const sway = Math.sin(t * 0.8 + i) * 5;
        const th = h * (0.30 + erRand(i * 9.1) * 0.24);
        ctx.strokeStyle = "rgba(8,14,10," + (0.35 + erRand(i) * 0.3) * s + ")";
        ctx.lineWidth = 3 + erRand(i * 5) * 6;
        ctx.beginPath();
        ctx.moveTo(bx, h);
        ctx.quadraticCurveTo(bx + sway, h - th * 0.6, bx + sway * 1.6, h - th);
        ctx.moveTo(bx + sway, h - th * 0.55);
        ctx.lineTo(bx + sway + (i % 2 ? 1 : -1) * 34, h - th * 0.72);
        ctx.stroke();
      }
    } else if (ERActiveEnvironment.id === "cemetery" || ERActiveEnvironment.id === "ruins") {
      // Tombstones / broken pillars
      for (let i = 0; i < 5; i++) {
        const gx = erRand(i * 7.3) * w;
        const gw = 16 + erRand(i * 2.1) * 26;
        const gh = 26 + erRand(i * 4.4) * 40;
        ctx.fillStyle = "rgba(6,8,10," + (0.4 + erRand(i) * 0.25) * s + ")";
        ctx.fillRect(gx, h - gh, gw, gh);
        ctx.fillRect(gx + gw * 0.3, h - gh - 8, gw * 0.4, 8);
      }
      // Distant movement — faint prowler silhouette
      const px = w * (0.2 + 0.6 * (0.5 + 0.5 * Math.sin(t * 0.15)));
      ctx.fillStyle = "rgba(0,0,0," + 0.35 * s + ")";
      ctx.beginPath();
      ctx.ellipse(px, h * 0.9, 12, 26, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (ERActiveEnvironment.id === "witch") {
      // Moon + ritual silhouette ring
      ctx.shadowColor = "rgba(226,232,240,0.8)";
      ctx.shadowBlur = 30 * s;
      ctx.fillStyle = "rgba(226,232,240," + 0.75 * s + ")";
      ctx.beginPath();
      ctx.arc(w * 0.82, h * 0.16, 26, 0, Math.PI * 2);
      ctx.fill();
      ctx.shadowBlur = 0;
    } else if (ERActiveEnvironment.id === "manor") {
      // Mansion silhouette + storm light
      const mx = w * 0.5, mw = w * 0.44, my = h * 0.6;
      ctx.fillStyle = "rgba(2,6,23," + 0.9 * s + ")";
      ctx.fillRect(mx - mw / 2, my - h * 0.2, mw, h * 0.4);
      if (Math.sin(t * 1.3) > 0.994) {
        ctx.fillStyle = "rgba(226,232,240," + 0.30 * s + ")";
        ctx.fillRect(0, 0, w, h);
      }
    } else if (ERActiveEnvironment.id === "cyber") {
      // Perspective neon floor grid
      const horizon = h * 0.62;
      ctx.strokeStyle = "rgba(34,211,238," + 0.35 * s + ")";
      ctx.lineWidth = 1;
      for (let i = 0; i <= 10; i++) {
        const y = horizon + (h - horizon) * Math.pow(i / 10, 2);
        ctx.globalAlpha = (0.2 + (i / 10) * 0.5) * s;
        ctx.beginPath(); ctx.moveTo(0, y); ctx.lineTo(w, y); ctx.stroke();
      }
      for (let i = -8; i <= 8; i++) {
        ctx.globalAlpha = 0.4 * s;
        ctx.beginPath();
        ctx.moveTo(w / 2 + i * 18, horizon);
        ctx.lineTo(w / 2 + i * w * 0.18, h);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    } else if (ERActiveEnvironment.id === "nebula" || ERActiveEnvironment.id === "void") {
      // Star / dust field
      ctx.fillStyle = "rgba(255,255,255," + 0.8 * s + ")";
      for (let i = 0; i < 40; i++) {
        const sx = erRand(i * 13.3) * w;
        const sy = erRand(i * 27.7) * h;
        const tw = 0.4 + 0.6 * Math.abs(Math.sin(t * 2 + i));
        ctx.globalAlpha = tw * s;
        ctx.beginPath();
        ctx.arc(sx, sy, erRand(i * 3.1) * 1.6 + 0.5, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }
    ctx.restore();

    // Ambient environmental glow (lighting identity of the scene)
    if (env.glow) {
      const g = ctx.createRadialGradient(w / 2, h * 0.45, 0, w / 2, h * 0.45, Math.max(w, h) * 0.7);
      g.addColorStop(0, env.glow.replace(/rgba\(([^)]+),[\d.]+\)/, (m, c) => "rgba(" + c + "," + (0.9 * s) + ")"));
      g.addColorStop(1, "transparent");
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, w, h);
    }
  }

  // ==========================================================
  // ATMOSPHERE LAYER — fog + particles tied to env palette
  // ==========================================================

  function erDrawAtmosphere(ctx, w, h, t, env) {
    const s = studioState.strength;
    if (s <= 0) return;
    const fog = env.fog * s;

    // Rolling fog band
    if (fog > 0.01) {
      for (let i = 0; i < 3; i++) {
        const fy = h * (0.55 + i * 0.16) + Math.sin(t * 0.5 + i * 2) * h * 0.04;
        const fg = ctx.createLinearGradient(0, fy - h * 0.12, 0, fy + h * 0.12);
        fg.addColorStop(0, "transparent");
        fg.addColorStop(0.5, "rgba(160,170,190," + fog * 0.35 + ")");
        fg.addColorStop(1, "transparent");
        ctx.fillStyle = fg;
        ctx.fillRect(0, fy - h * 0.12, w, h * 0.24);
      }
    }

    // Floating particles in env palette (stateless — nothing to leak)
    const count = Math.round(14 + 18 * s);
    for (let i = 0; i < count; i++) {
      const px = erRand(i * 5.7) * w + Math.sin(t * 0.7 + i) * 14;
      const py = ((erRand(i * 11.3) + t * (0.02 + erRand(i * 2.2) * 0.05)) % 1) * h;
      const size = 1 + erRand(i * 8.8) * 2.4;
      const col = env.palette[i % env.palette.length];
      const flicker = 0.35 + 0.35 * Math.sin(t * 2.2 + i * 1.7);
      ctx.globalAlpha = Math.max(0, flicker) * s;
      ctx.fillStyle = "rgba(" + col + ",0.9)";
      ctx.beginPath();
      ctx.arc(px, py, size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // Witch/Zombie streaking motes (ember/spore feel)
    if (ERActiveEnvironment.id === "witch" || ERActiveEnvironment.id === "hellfire" || ERActiveEnvironment.id === "patch") {
      for (let i = 0; i < 10; i++) {
        const ex = erRand(i * 3.3) * w;
        const ey = h - ((erRand(i * 6.1) + t * 0.06) % 1) * h * 0.7;
        ctx.globalAlpha = 0.4 * s;
        ctx.strokeStyle = ERActiveEnvironment.id === "witch" ? "rgba(74,222,128,0.8)" : "rgba(251,146,60,0.8)";
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(ex + Math.sin(t * 3 + i) * 4, ey - 10);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }
  }

  // ==========================================================
  // FRAME LAYER (rendered OVER the effect)
  // ==========================================================

  function erDrawFrame(ctx, w, h, t, env) {
    const s = studioState.strength;
    if (s <= 0) return;

    const style = env.frame;

    if (style === "letterbox") {
      const bar = h * 0.10;
      ctx.fillStyle = "rgba(0,0,0," + 0.92 * s + ")";
      ctx.fillRect(0, 0, w, bar);
      ctx.fillRect(0, h - bar, w, bar);
    }

    // Vignette tuned per environment
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.34, w / 2, h / 2, Math.max(w, h) * 0.74);
    const dark = style === "letterbox" ? 0.30 : style === "organic" ? 0.42 : 0.24;
    vg.addColorStop(0, "transparent");
    vg.addColorStop(1, "rgba(0,0,0," + dark * s + ")");
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, w, h);

    // Coloured frame edge glow + corner brackets
    const col = env.palette[0];
    ctx.strokeStyle = "rgba(" + col + "," + 0.45 * s + ")";
    ctx.lineWidth = 3;
    ctx.strokeRect(6, 6, w - 12, h - 12);

    const L = Math.max(16, w * 0.045);
    ctx.lineWidth = 4;
    [[8, 8, 1, 1], [w - 8, 8, -1, 1], [8, h - 8, 1, -1], [w - 8, h - 8, -1, -1]].forEach(([cx, cy, dx, dy]) => {
      ctx.beginPath();
      ctx.moveTo(cx + dx * L, cy);
      ctx.lineTo(cx, cy);
      ctx.lineTo(cx, cy + dy * L);
      ctx.stroke();
    });

    // Environment label — reinforces "filter belongs to scene"
    if (ERActiveEnvironment.label) {
      ctx.fillStyle = "rgba(" + col + "," + 0.8 * s + ")";
      ctx.font = "bold 10px monospace";
      ctx.textAlign = "left";
      ctx.fillText("☾ " + ERActiveEnvironment.label.toUpperCase() + " ENVIRONMENT", 18, h - 18);
    }
  }

  // ==========================================================
  // COMPOSITING ENTRY — called from the render pipeline
  // ==========================================================

  function applyStudioEnvironmentStack(ctx, w, h, time) {
    if (!ERActiveEnvironment.id && currentFilter) {
      applyEffectEnvironment(currentFilter);
    }
    const env = ER_ENVIRONMENTS[ERActiveEnvironment.id] || ER_ENVIRONMENTS.portrait;
    const t = studioState.animationEnabled ? time : 0;

    if (studioState.backgroundEnabled && studioState.strength > 0) {
      erDrawEnvironmentBackdrop(ctx, w, h, t, env);
      erDrawAtmosphere(ctx, w, h, t, env);
    }
  }

  function applyStudioFrameStack(ctx, w, h, time) {
    if (!studioState.backgroundEnabled || studioState.strength <= 0) return;
    const env = ER_ENVIRONMENTS[ERActiveEnvironment.id] || ER_ENVIRONMENTS.portrait;
    const t = studioState.animationEnabled ? time : 0;
    erDrawFrame(ctx, w, h, t, env);
  }

  window.WEBZONEBW_ER_SMART_ENV = {
    resolve: resolveEffectEnvironment,
    library: ER_ENVIRONMENTS,
    active: ERActiveEnvironment,
    state: studioState,
    applyEnv: applyEffectEnvironment,
    resetEnv: teardownStudioEnvironment
  };

  // ==========================================================
  // STUDIO CONTROL WIRING (Effect / Animation / Strength /
  // Background / Reset) — strength drives REAL rendering.
  // ==========================================================

  erLoadStudioState();
  isFaceTrackingEnabled = studioState.faceTrackingEnabled;
  isStudioLightEnabled = studioState.studioLightEnabled;
  isAutoHdEnabled = studioState.autoHdEnabled;
  isDenoiseEnabled = studioState.denoiseEnabled;
  isFacingUser = studioState.cameraFacingUser;
  erSyncCameraFacingLabel();
  [
    [autoHdBtn, isAutoHdEnabled],
    [autoHdBtnFloating, isAutoHdEnabled],
    [denoiseBtn, isDenoiseEnabled],
    [studioLightBtn, isStudioLightEnabled],
    [studioLightBtnFloating, isStudioLightEnabled],
  ].forEach(([button, enabled]) => {
    if (button) button.classList.toggle("active", enabled);
  });
  if (studioState.selectedFilter && studioState.selectedFilter !== "cartoon") {
    setTimeout(() => {
      const savedConfig = allFilterConfigs.find(
        (config) => config.id === studioState.selectedFilter,
      );
      if (!savedConfig) {
        studioState.selectedFilter = "cartoon";
        erSaveStudioState();
        return;
      }

      const restoreFilter = () => selectFilter(savedConfig.id);
      if (savedConfig.isPremium) {
        isFeatureAvailable(savedConfig.id).then((available) => {
          if (available) restoreFilter();
        });
      } else {
        restoreFilter();
      }
    }, 0);
  }

  function erSyncStudioControlsUI() {
    const tE = document.getElementById("erToggleEffect");
    const tA = document.getElementById("erToggleAnimation");
    const tB = document.getElementById("erToggleBackground");
    const sR = document.getElementById("erStrengthRange");
    const sL = document.getElementById("erStrengthValue");
    if (tE) tE.checked = studioState.effectEnabled;
    if (tA) tA.checked = studioState.animationEnabled;
    if (tB) tB.checked = studioState.backgroundEnabled;
    if (sR) sR.value = Math.round(studioState.strength * 100);
    if (sL) sL.textContent = Math.round(studioState.strength * 100) + "%";
  }

  function erBindStudioControls() {
    const tE = document.getElementById("erToggleEffect");
    const tA = document.getElementById("erToggleAnimation");
    const tB = document.getElementById("erToggleBackground");
    const sR = document.getElementById("erStrengthRange");
    const rB = document.getElementById("erResetStudioBtn");

    if (tE && tE.dataset.erBound !== "1") {
      tE.dataset.erBound = "1";
      tE.addEventListener("change", () => {
        studioState.effectEnabled = tE.checked;
        erSaveStudioState();
        showSwipeToast(tE.checked ? "✨" : "⛔", tE.checked ? "Effect ON" : "Effect OFF");
      });
    }
    if (tA && tA.dataset.erBound !== "1") {
      tA.dataset.erBound = "1";
      tA.addEventListener("change", () => {
        studioState.animationEnabled = tA.checked;
        erSaveStudioState();
        showSwipeToast(tA.checked ? "🎬" : "⏸", tA.checked ? "Animation ON" : "Animation Frozen");
      });
    }
    if (tB && tB.dataset.erBound !== "1") {
      tB.dataset.erBound = "1";
      tB.addEventListener("change", () => {
        studioState.backgroundEnabled = tB.checked;
        if (!tB.checked) teardownStudioEnvironment(); // clean removal, no fog/frame leftovers
        erSaveStudioState();
        showSwipeToast(tB.checked ? "🌍" : "🚫", tB.checked ? "Environment ON" : "Environment OFF");
      });
    }
    if (sR && sR.dataset.erBound !== "1") {
      sR.dataset.erBound = "1";
      sR.addEventListener("input", () => {
        erSetStrength(sR.value / 100);
        erSyncStudioControlsUI();
      });
    }
    if (rB && rB.dataset.erBound !== "1") {
      rB.dataset.erBound = "1";
      rB.addEventListener("click", () => {
        studioState = {
          ...studioState,
          effectEnabled: true,
          animationEnabled: true,
          backgroundEnabled: true,
          strength: 1.0,
          selectedFilter: "cartoon"
        };
        erSaveStudioState();
        teardownStudioEnvironment();
        selectFilter("cartoon");
        erSyncStudioControlsUI();
        showSwipeToast("♻️", "Studio Reset");
      });
    }

    erSyncStudioControlsUI();
  }

  window.WEBZONEBW_ER_UTIL.onReady(erBindStudioControls);
  setTimeout(erBindStudioControls, 600); // late-mounted safety

  /*
   * IMPORTANT:
   * snapLensTrack was already declared near the top of this
   * function. Do NOT redeclare it here.
   */

  const smartStatusIcon = document.getElementById("smartStatusIcon");

  const smartStatusText = document.getElementById("smartStatusText");

  const smartInventoryBadge = document.getElementById("smartInventoryBadge");

  const faceChipDot = document.getElementById("faceChipDot");

  const faceChipStatus = document.getElementById("faceChipStatus");

  const faceProximityMetric = document.getElementById("faceProximityMetric");

  const faceLightingMetric = document.getElementById("faceLightingMetric");

  const touchTargetCrosshair = document.getElementById("touchTargetCrosshair");

  // Dynamic Filter Inventory Manager
  // based on Face Detection & Active Category
  function getCuratedFilterConfigs() {
    const visibleIds = new Set(
      Array.from(document.querySelectorAll("#effectsCardGrid .effect-card"),
        (card) => card.dataset.filter),
    );
    return allFilterConfigs.filter((filter) => visibleIds.has(filter.id));
  }

  function getActiveInventoryFilters() {
    const curatedFilters = getCuratedFilterConfigs();
    if (activeSmartCategory === "face") {
      return curatedFilters.filter((f) => f.category === "face");
    }

    if (activeSmartCategory === "scene") {
      return curatedFilters.filter((f) => f.category === "scene");
    }

    if (activeSmartCategory !== "smart" && activeSmartCategory !== "all") {
      const byCat = curatedFilters.filter(
        (f) => f.category === activeSmartCategory,
      );

      if (byCat.length > 0) {
        return byCat;
      }
    }

    if (activeSmartCategory === "all") {
      return curatedFilters;
    }

    // "smart" category:
    // Auto-prioritize based on real-time face detection
    if (isFaceDetected) {
      const faceFilters = curatedFilters.filter((f) => f.category === "face");

      const otherFilters = curatedFilters.filter(
        (f) => f.category !== "face",
      );

      return [...faceFilters, ...otherFilters];
    } else {
      const sceneFilters = curatedFilters.filter(
        (f) => f.category === "scene" || f.category === "magazine",
      );

      const otherFilters = curatedFilters.filter(
        (f) => f.category !== "scene" && f.category !== "magazine",
      );

      return [...sceneFilters, ...otherFilters];
    }
  }

  // Render / Update Snapchat Circular Lens Carousel Dynamically
  function renderSmartLensTrack() {
    if (!snapLensTrack) return;

    const currentList = getActiveInventoryFilters();

    /* UI/UX AUDIT FIX —
     * The dock previously showed only 7 lenses and pushed the rest
     * behind the "More" panel, forcing users through 3+ taps to reach
     * scene filters like Retro 90s. The dock is a horizontal scroller,
     * so show ALL category lenses in one tappable strip. One tap from
     * the camera now applies any lens — no panel detour. */
    const visibleLenses = currentList.slice();

    // Make sure currentFilter is included
    if (!visibleLenses.some((f) => f.id === currentFilter)) {
      const currentCfg = getCuratedFilterConfigs().find((f) => f.id === currentFilter);

      if (currentCfg) {
        visibleLenses.unshift(currentCfg);
      }
    }

    snapLensTrack.innerHTML = "";

    visibleLenses.forEach((config) => {
      const btn = document.createElement("button");

      btn.type = "button";

      btn.className = `er-lens-bubble ${
        config.id === currentFilter ? "active" : ""
      }`;

      btn.dataset.filter = config.id;

      btn.title = `${config.name} (${config.category.toUpperCase()}${
        config.isPremium && !isUserPremium() ? " • Premium 🔒" : ""
      })`;

      const circle = document.createElement("div");

      circle.className = `lens-bubble-circle ${
        config.id === currentFilter ? "active-glow" : ""
      }`;

      circle.textContent = config.icon;

      if (config.isPremium && !isUserPremium()) {
        circle.classList.add("premium-locked");
      }

      const label = document.createElement("span");

      label.className = "lens-bubble-label";

      label.textContent = config.name.split(" ")[0];

      btn.appendChild(circle);
      btn.appendChild(label);

      /* Copy lens link button — shareable URL with the lens pre-selected */
      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "lens-copy-btn";
      copyBtn.title = `Copy link to ${config.name}`;
      copyBtn.setAttribute("aria-label", `Copy ${config.name} lens link`);
      copyBtn.innerHTML = "🔗";
      copyBtn.addEventListener("click", (ev) => {
        ev.stopPropagation();
        const baseUrl = window.location.origin + window.location.pathname;
        const shareUrl = new URL(baseUrl);
        shareUrl.searchParams.set("filter", config.id);
        const urlText = shareUrl.toString();
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(urlText).then(() => {
            const original = copyBtn.textContent;
            copyBtn.textContent = "✅";
            setTimeout(() => { copyBtn.textContent = original; }, 1400);
          });
        } else {
          // Fallback for older browsers
          const ta = document.createElement("textarea");
          ta.value = urlText;
          ta.style.position = "fixed";
          ta.style.opacity = "0";
          document.body.appendChild(ta);
          ta.select();
          document.execCommand("copy");
          document.body.removeChild(ta);
        }
      });

      btn.appendChild(copyBtn);

      btn.addEventListener("click", () => {
        selectFilter(config.id);
      });

      snapLensTrack.appendChild(btn);
    });

    /* UI/UX AUDIT — the "More" bubble stays as a search entry point,
       but every lens itself is now directly in the dock, so it is no
       longer the only way to reach scene/pose filters. */
    const moreBtn = document.createElement("button");

    moreBtn.type = "button";

    moreBtn.className = "er-lens-bubble more-lens-btn";

    moreBtn.id = "openAllEffectsBtn";

    moreBtn.title = "Search all effects";

    moreBtn.innerHTML = `
            <div class="lens-bubble-circle">🔍</div>
            <span class="lens-bubble-label">Search</span>
        `;

    moreBtn.addEventListener("click", () => {
      const effectsPanel = document.getElementById("effectsPanel");

      if (effectsPanel) {
        effectsPanel.classList.add("open");
      }
    });

    snapLensTrack.appendChild(moreBtn);
  }

  // Update Telemetry & Status Badges
  function updateSmartInventoryUI() {
    const inventory = getActiveInventoryFilters();

    const curatedFilters = getCuratedFilterConfigs();
    const faceCount = curatedFilters.filter(
      (f) => f.category === "face",
    ).length;

    const sceneCount = curatedFilters.filter(
      (f) => f.category === "scene",
    ).length;

    if (smartStatusText && smartStatusIcon) {
      if (isTouchLocked) {
        smartStatusIcon.textContent = "🎯";

        smartStatusText.textContent = "Touch-Locked AR Active";
      } else if (isFaceDetected) {
        smartStatusIcon.textContent = "👤";

        smartStatusText.textContent = detectionMethod === "native"
          ? "Smart Face ER: Face detected"
          : "Smart Face ER: Face estimate";
      } else {
        smartStatusIcon.textContent = "🌍";

        smartStatusText.textContent = "Smart Scene Shaders: Active";
      }
    }

    if (smartInventoryBadge) {
      if (
        activeSmartCategory === "face" ||
        (activeSmartCategory === "smart" && isFaceDetected)
      ) {
        smartInventoryBadge.textContent = `👤 ${faceCount} Face ER Lenses Ready`;

        smartInventoryBadge.classList.remove("scene-mode");
      } else if (
        activeSmartCategory === "scene" ||
        activeSmartCategory === "magazine"
      ) {
        smartInventoryBadge.textContent = `🌍 ${sceneCount} Scene Shaders Active`;

        smartInventoryBadge.classList.add("scene-mode");
      } else {
        smartInventoryBadge.textContent = `✨ ${inventory.length} Effects Available`;

        smartInventoryBadge.classList.remove("scene-mode");
      }
    }

    // Mobile Telemetry Top Bar
    if (faceChipDot && faceChipStatus) {
      faceChipDot.className = "face-chip-dot";

      if (isTouchLocked) {
        faceChipDot.classList.add("touch-locked");

        faceChipStatus.textContent = "🎯 Touch Lock Anchored";
      } else if (!isFaceTrackingEnabled) {
        faceChipDot.classList.add("idle");

        faceChipStatus.textContent = "Face Tracking Off";
      } else if (isFaceDetected) {
        faceChipDot.classList.add("locked");

        faceChipStatus.textContent = detectionMethod === "native"
          ? "👤 Face Detected"
          : "👤 Face Estimate";
      } else if (!mediaStream && !isDemoMode && studioMode !== "upload") {
        faceChipDot.classList.add("idle");

        faceChipStatus.textContent = "Camera Off";
      } else if (isDemoMode) {
        faceChipDot.classList.add("idle");

        faceChipStatus.textContent = "Preview Mode · No live face data";
      } else {
        faceChipDot.classList.add("scanning");

        faceChipStatus.textContent = "👤 Auto-Scanning Face...";
      }
    }

    if (faceProximityMetric) {
      if (!mediaStream && !isDemoMode) {
        faceProximityMetric.textContent = "🎯 Face Engine Idle";
      } else if (currentProximity === "close") {
        faceProximityMetric.textContent = "📐 Move Back";
      } else if (currentProximity === "far") {
        faceProximityMetric.textContent = "🔍 Step Closer";
      } else {
        faceProximityMetric.textContent = "🎯 Optimal Range";
      }
    }

    if (faceLightingMetric) {
      if (!mediaStream && !isDemoMode) {
        faceLightingMetric.textContent = "⚡ Light Check Off";
      } else if (currentLighting === "low") {
        faceLightingMetric.textContent = "🌙 Low Light";
      } else if (currentLighting === "bright") {
        faceLightingMetric.textContent = "☀️ High Lumens";
      } else {
        faceLightingMetric.textContent = "⚡ Studio Light";
      }
    }
  }

  let toastTimeout = null;

  function showSwipeToast(icon, title) {
    if (!canvasSwipeToast) return;

    if (canvasSwipeIcon) {
      canvasSwipeIcon.textContent = icon;
    }

    if (canvasSwipeText) {
      canvasSwipeText.textContent = title;
    }

    canvasSwipeToast.classList.add("visible");

    if (toastTimeout) {
      clearTimeout(toastTimeout);
    }

    toastTimeout = setTimeout(() => {
      canvasSwipeToast.classList.remove("visible");
    }, 1200);
  }

  function isUserPremium() {
    /*
     * Premium access can come from:
     * 1. A verified WebZoneBW ER Studio license ($5.99 USD purchase verified server-side)
     * 2. Halloween promotional access (server-validated temporary access)
     * No localStorage shortcuts can unlock premium lenses.
     */
    if (
      window.WEBZONEBW_LICENSE &&
      typeof window.WEBZONEBW_LICENSE.hasActiveLicense === "function"
    ) {
      return window.WEBZONEBW_LICENSE.hasActiveLicense();
    }

    return false;
  }

  async function isFeatureAvailable(featureId) {
    /*
     * Check if a feature is available through:
     * 1. Paid license
     * 2. Promotional access (Halloween promotion)
     * 3. 24-hour FaceFilter entitlement
     */
    // Check 24-hour entitlement first
    const has24HourAccess = await checkFaceFilterAccess(featureId);
    if (has24HourAccess) {
      return true;
    }

    if (
      window.WEBZONEBW_LICENSE &&
      typeof window.WEBZONEBW_LICENSE.isPromoFeatureAvailable === "function"
    ) {
      // Check promotional access first
      if (window.WEBZONEBW_LICENSE.isPromoFeatureAvailable(featureId)) {
        return true;
      }
    }

    // Fall back to regular premium check
    return isUserPremium();
  }

  // Initialize user session
  async function initializeUserSession() {
    try {
      // Check if we already have a session
      const response = await webzonebwApiFetch("/api/session");
      if (response.ok) {
        const session = await response.json();
        if (session.success) {
          if (session.sessionId) {
            sessionStorage.setItem(WEBZONEBW_SESSION_KEY, session.sessionId);
          }
          return session;
        }
      }

      // Create new session
      const userEmail = "demo@example.com"; // Default demo user
      const loginResponse = await webzonebwApiFetch("/api/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: userEmail })
      });

      if (loginResponse.ok) {
        const session = await loginResponse.json();
        if (session.sessionId) {
          sessionStorage.setItem(WEBZONEBW_SESSION_KEY, session.sessionId);
        }
        return session;
      }
    } catch (error) {
      console.error("[WEBZONEBW] Session initialization failed:", error);
      return null;
    }
  }

  // Direct PayPal checkout for FaceFilter purchases
  async function launchFaceFilterPayPalCheckout(filterId, purchaseId, paypalOrderId) {
    try {
      // Get PayPal client ID
      const clientResponse = await webzonebwApiFetch("/api/paypal/client-id");
      if (!clientResponse.ok) {
        throw new Error("PayPal client ID not available");
      }

      const clientData = await clientResponse.json();
      const clientId = clientData.clientId;

      // Load PayPal SDK
      if (!window.paypal) {
        const script = document.createElement('script');
        script.src = `https://www.paypal.com/sdk/js?client-id=${clientId}&currency=${clientData.currency}`;
        script.async = true;
        script.onload = () => initializeFaceFilterPayPal(clientId, filterId, purchaseId, paypalOrderId);
        document.head.appendChild(script);
      } else {
        initializeFaceFilterPayPal(clientId, filterId, purchaseId, paypalOrderId);
      }
    } catch (error) {
      console.error("[WEBZONEBW] PayPal checkout initialization failed:", error);
      showSwipeToast("❌", "Failed to initialize PayPal checkout");
    }
  }

  // Initialize PayPal buttons for FaceFilter purchase
  function initializeFaceFilterPayPal(clientId, filterId, purchaseId, paypalOrderId) {
    if (!window.paypal || !window.paypal.Buttons) {
      console.error("[WEBZONEBW] PayPal SDK not loaded");
      showSwipeToast("❌", "PayPal checkout unavailable");
      return;
    }

    // Create PayPal buttons
    const paypalContainer = document.createElement('div');
    paypalContainer.id = 'facefilter-paypal-container';
    paypalContainer.style.position = 'fixed';
    paypalContainer.style.top = '0';
    paypalContainer.style.left = '0';
    paypalContainer.style.width = '100%';
    paypalContainer.style.height = '100%';
    paypalContainer.style.backgroundColor = 'rgba(0,0,0,0.8)';
    paypalContainer.style.zIndex = '9999';
    paypalContainer.style.display = 'flex';
    paypalContainer.style.alignItems = 'center';
    paypalContainer.style.justifyContent = 'center';

    paypalContainer.innerHTML = `
      <div style="background: white; border-radius: 12px; padding: 24px; max-width: 500px; width: 90%;">
        <div style="text-align: center; margin-bottom: 20px;">
          <h3 style="margin: 0 0 8px 0;">Complete Your Purchase</h3>
          <p style="color: #6b7280; margin: 0;">24-hour access to ${getFilterDisplayName(filterId)}</p>
        </div>
        <div id="paypal-buttons-container"></div>
        <div style="text-align: center; margin-top: 16px;">
          <button id="cancel-paypal-btn" style="background: #6b7280; color: white; border: none; padding: 8px 16px; border-radius: 6px; cursor: pointer;">Cancel</button>
        </div>
      </div>
    `;

    document.body.appendChild(paypalContainer);

    // Cancel button handler
    paypalContainer.querySelector('#cancel-paypal-btn').addEventListener('click', () => {
      paypalContainer.remove();
      showSwipeToast("❌", "Payment cancelled");
    });

    // Create PayPal buttons
    window.paypal.Buttons({
      style: {
        layout: 'vertical',
        color: 'gold',
        shape: 'pill',
        height: 50,
        label: 'pay',
        tagline: false
      },

      createOrder: function() {
        console.log(`[WEBZONEBW] Creating PayPal order for FaceFilter purchase: ${purchaseId}`);
        return paypalOrderId;
      },

      onApprove: function(data) {
        console.log(`[WEBZONEBW] PayPal approved: ${data.orderID}`);

        // Show processing state
        paypalContainer.querySelector('#paypal-buttons-container').innerHTML = `
          <div style="text-align: center; padding: 20px;">
            <div style="width: 50px; height: 50px; border: 3px solid #3b82f6; border-top: 3px solid transparent; border-radius: 50%; animation: spin 1s linear infinite; margin: 0 auto 16px;"></div>
            <p style="margin: 0; color: #6b7280;">Processing payment...</p>
          </div>
        `;

        // Capture the payment
        webzonebwApiFetch("/api/paypal/capture", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            orderId: data.orderID,
            email: window.currentFaceFilterPurchase?.userEmail || "user@example.com"
          })
        })
        .then(response => response.json())
        .then(result => {
          if (result.success && result.status === "COMPLETED") {
            // Payment successful - wait for webhook to process
            paypalContainer.querySelector('#paypal-buttons-container').innerHTML = `
              <div style="text-align: center; padding: 20px;">
                <div style="font-size: 48px; margin-bottom: 16px;">✅</div>
                <p style="margin: 0; color: #10b981; font-weight: 600;">Payment Successful!</p>
                <p style="margin: 8px 0 0 0; color: #6b7280; font-size: 14px;">Activating your 24-hour access...</p>
              </div>
            `;

            // Wait for webhook to process and refresh FaceFilter state
            setTimeout(() => {
              refreshFaceFilterAccess();
              paypalContainer.remove();
              showSwipeToast("✅", "24-hour access activated!");
            }, 3000);
          } else {
            throw new Error(result.error || "Payment verification failed");
          }
        })
        .catch(error => {
          console.error("[WEBZONEBW] Payment capture failed:", error);
          paypalContainer.querySelector('#paypal-buttons-container').innerHTML = `
            <div style="text-align: center; padding: 20px;">
              <div style="font-size: 48px; margin-bottom: 16px;">❌</div>
              <p style="margin: 0; color: #ef4444; font-weight: 600;">Payment Failed</p>
              <p id="paypal-payment-error" style="margin: 8px 0 0 0; color: #6b7280; font-size: 14px;"></p>
            </div>
          `;
          paypalContainer.querySelector("#paypal-payment-error").textContent =
            (error && error.message) || "Payment could not be verified. Please try again.";
        });
      },

      onCancel: function() {
        console.log("[WEBZONEBW] PayPal payment cancelled");
        paypalContainer.remove();
        showSwipeToast("❌", "Payment cancelled");
      },

      onError: function(err) {
        console.error("[WEBZONEBW] PayPal error:", err);
        paypalContainer.remove();
        showSwipeToast("❌", "Payment error occurred");
      }

    }).render('#paypal-buttons-container');
  }

  // Refresh FaceFilter access after payment
  async function refreshFaceFilterAccess() {
    try {
      const purchaseInfo = window.currentFaceFilterPurchase;
      if (purchaseInfo) {
        const response = await webzonebwApiFetch("/api/facefilter/refresh", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            userEmail: purchaseInfo.userEmail,
            userId: purchaseInfo.userId
          })
        });

        const data = await response.json();
        if (data.success && data.entitlements.length > 0) {
          // Trigger FaceFilter UI update
          if (typeof window.updateFaceFilterUI === "function") {
            window.updateFaceFilterUI();
          }
        }
      }
    } catch (error) {
      console.warn("[WEBZONEBW] FaceFilter refresh failed:", error);
    }
  }

  async function checkFaceFilterAccess(filterId) {
    try {
      // Initialize session if needed
      let session = null;
      try {
        const sessionResponse = await webzonebwApiFetch("/api/session");
        if (sessionResponse.ok) {
          session = await sessionResponse.json();
        }
      } catch (e) {
        // Session check failed, will create new one
      }

      if (!session) {
        session = await initializeUserSession();
      }

      let userId = null;
      let userEmail = null;

      if (session && session.success) {
        userId = session.userId;
        userEmail = session.userEmail;
      } else {
        return false;
      }

      const response = await webzonebwApiFetch("/api/facefilter/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          filterId: filterId,
          userId: userId,
          userEmail: userEmail
        })
      });

      const data = await response.json();
      return data.success && data.hasAccess;
    } catch (error) {
      console.error("[WEBZONEBW FACEFILTER] Access check failed:", error);
      return false;
    }
  }

  async function selectFilter(filterName, direction = "none") {
    const config = allFilterConfigs.find((c) => c.id === filterName) || {
      id: filterName,
      name: filterName.toUpperCase(),
      icon: "✨",
      category: "scene",
    };

    // Check if feature is available (paid license OR promotional access)
    if (config.isPremium && !(await isFeatureAvailable(filterName))) {
      // Check if this is a 24-hour offer filter
      const is24HourFilter = ['halo', 'witch-ritual', 'haunted-forest', 'vr-cyberdeck', 'vr-mansion', 'pumpkin-pose'].includes(filterName);

      if (is24HourFilter) {
        // Show 24-hour offer modal
        await show24HourOfferModal(filterName, config);
        return;
      } else if (window.WEBZONEBW_LICENSE && window.WEBZONEBW_LICENSE.hasPromoAccess()) {
        // User has promo access but this specific feature isn't included
        showSwipeToast("🎃", "Feature not in Halloween pack");
      } else {
        // User doesn't have any access - show checkout
        showSwipeToast("🔒", "Premium License Required!");

        // Remember which lens the user wanted so it can be unlocked and
        // applied automatically as soon as the checkout succeeds.
        pendingLensUnlockRequest = filterName;

        if (
          window.WEBZONEBW_LICENSE &&
          typeof window.WEBZONEBW_LICENSE.openCheckout === "function"
        ) {
          window.WEBZONEBW_LICENSE.openCheckout();
        }
      }

      return;
    }

    // Access granted (or already had it) - clear any pending unlock request
    // for this lens so the checkout-success listener doesn't re-trigger it.
    if (pendingLensUnlockRequest === filterName) {
      pendingLensUnlockRequest = null;
    }

    currentFilter = filterName;
    studioState.selectedFilter = filterName;
    erSaveStudioState();

    /* SMART ENVIRONMENT SWITCH —
     * stop previous env → teardown leftovers → load the new
     * environment metadata → initialize its atmosphere/frame.
     * Zombie → Witch removes ALL zombie fog/particles/frames. */
    applyEffectEnvironment(filterName);

    // Update active pill text
    if (slideActivePill) {
      slideActivePill.textContent = `${config.icon} ${config.name}`;
    }

    // Show floating on-screen feedback
    if (direction === "left") {
      showSwipeToast("👉", `${config.icon} ${config.name}`);
    } else if (direction === "right") {
      showSwipeToast("👈", `${config.icon} ${config.name}`);
    } else {
      showSwipeToast(config.icon, config.name);
    }

    // Update active class on quick WebZoneBW button
    if (quickWebzoneBtn) {
      if (filterName === "webzonebw") {
        quickWebzoneBtn.style.boxShadow = "0 0 20px rgba(56, 189, 248, 0.7)";
      } else {
        quickWebzoneBtn.style.boxShadow = "";
      }
    }

    // Sync circular lens tray active state
    const bubbles = document.querySelectorAll(".er-lens-bubble");
    const scrollBehavior = window.matchMedia("(prefers-reduced-motion: reduce)").matches
      ? "auto"
      : "smooth";

    bubbles.forEach((bubble) => {
      if (bubble.dataset.filter === filterName) {
        bubble.classList.add("active");

        const circle = bubble.querySelector(".lens-bubble-circle");

        if (circle) {
          circle.classList.add("active-glow");
        }

        if (!isElementInViewport(bubble)) {
          bubble.scrollIntoView({
            behavior: scrollBehavior,
            block: "nearest",
            inline: "center",
          });
        }
      } else {
        bubble.classList.remove("active");

        const circle = bubble.querySelector(".lens-bubble-circle");

        if (circle) {
          circle.classList.remove("active-glow");
        }
      }
    });

    // Sync Right Drawer / Panel effect cards
    const effectCards = document.querySelectorAll(".effect-card");

    effectCards.forEach((card) => {
      const isSelected = card.dataset.filter === filterName;
      card.setAttribute("aria-pressed", String(isSelected));
      if (isSelected) {
        card.classList.add("active");

        if (
          !document.body.classList.contains("er-camera-focus-mode") &&
          !isElementInViewport(card)
        ) {
          card.scrollIntoView({
            behavior: scrollBehavior,
            block: "nearest",
            inline: "nearest",
          });
        }
      } else {
        card.classList.remove("active");
      }
    });

    // Hide magazine cover if not a magazine filter
    const isMag = ["time", "wired", "forbes", "vogue", "cyber"].includes(
      filterName,
    );

    if (isMag) {
      activeMagazine = filterName;

      if (magPanel) {
        magPanel.classList.add("show");
      }

      magItemBtns.forEach((btn) => {
        btn.classList.toggle("active", btn.dataset.mag === filterName);
      });
    } else {
      activeMagazine = "none";

      if (magPanel && currentFilter !== "magazine") {
        magPanel.classList.remove("show");
      }
    }

    setHighlightStep(7);
  }

  window.WEBZONEBW_ER = window.WEBZONEBW_ER || {};
  window.WEBZONEBW_ER.applyFilter = selectFilter;

  function slideNext() {
    const inventory = getActiveInventoryFilters();

    const currIdx = inventory.findIndex((f) => f.id === currentFilter);

    const nextIdx = (currIdx + 1 + inventory.length) % inventory.length;

    selectFilter(inventory[nextIdx].id, "left");
  }

  function slidePrev() {
    const inventory = getActiveInventoryFilters();

    const currIdx = inventory.findIndex((f) => f.id === currentFilter);

    const prevIdx = (currIdx - 1 + inventory.length) % inventory.length;

    selectFilter(inventory[prevIdx].id, "right");
  }

  // Quick WebZoneBW signature button
  if (quickWebzoneBtn) {
    quickWebzoneBtn.addEventListener("click", () => {
      selectFilter("webzonebw");
    });
  }
  // ==========================================================
  // HIDDEN EFFECTS DRAWER / MOBILE CONTROLS
  // ==========================================================

  if (toggleDrawerBtn && effectsHiddenDrawer) {
    toggleDrawerBtn.addEventListener("click", () => {
      const isCollapsed = effectsHiddenDrawer.classList.contains("collapsed");

      if (isCollapsed) {
        effectsHiddenDrawer.classList.remove("collapsed");
        toggleDrawerBtn.classList.add("open");
        toggleDrawerBtn.setAttribute("aria-expanded", "true");

        if (drawerArrowIcon) {
          drawerArrowIcon.textContent = "▲";
        }
      } else {
        effectsHiddenDrawer.classList.add("collapsed");
        toggleDrawerBtn.classList.remove("open");
        toggleDrawerBtn.setAttribute("aria-expanded", "false");

        if (drawerArrowIcon) {
          drawerArrowIcon.textContent = "▼";
        }
      }
    });
  }

  // ==========================================================
  // 24-HOUR OFFER MODAL
  // ==========================================================

  async function show24HourOfferModal(filterId, filterConfig) {
    return new Promise((resolve) => {
      const renderModal = (offerData) => {
        // Fallback prices must match the server-side FACEFILTER_CONFIG in paypal-routes.js
        const FACEFILTER_FALLBACK_OFFERS = {
          'halo': { price: 1.99, duration: 24 },
          'witch-ritual': { price: 2.99, duration: 24 },
          'haunted-forest': { price: 3.99, duration: 24 },
          'vr-cyberdeck': { price: 4.99, duration: 24 },
          'vr-mansion': { price: 5.99, duration: 24 },
          'pumpkin-pose': { price: 1.99, duration: 24 }
        };
        const fallback = FACEFILTER_FALLBACK_OFFERS[filterId] || { price: 1.99, duration: 24 };
        const offer = (offerData && offerData.offer) || fallback;
        const refundPolicy = (offerData && offerData.refundPolicy) || "24-hour passes activate immediately upon completion.";
        const parsedPrice = Number(offer.price);
        const priceLabel = Number.isFinite(parsedPrice) && parsedPrice >= 0
          ? parsedPrice.toFixed(2)
          : fallback.price.toFixed(2);
        const parsedDuration = Number(offer.duration);
        const durationLabel = Number.isFinite(parsedDuration) && parsedDuration > 0
          ? `${parsedDuration} hours`
          : "24 hours";

        // Create streamlined modal for direct purchase or instant license/promo activation
        const modal = document.createElement("div");
        modal.id = "facefilterOfferModal";
        modal.className = "er-modal-backdrop";
        modal.setAttribute("role", "dialog");
        modal.setAttribute("aria-labelledby", "offer-title");
        modal.setAttribute("aria-modal", "true");

        modal.innerHTML = `
          <div class="er-modal-card">
            <div class="er-modal-header">
              <div id="offer-title">
                ${getFilterDisplayName(filterId)} — ${durationLabel} Access
              </div>
              <div style="color:#ef4444;font-size:11px;margin-top:4px;">${refundPolicy}</div>
            </div>
            <div class="er-modal-body">
              <div class="offer-price">$${priceLabel} once</div>
              <button id="offer-pay-btn" class="offer-pay-btn">Buy Now</button>
              <button id="offer-license-btn" class="offer-license-btn">Unlock All (Premium)</button>
            </div>
            <div class="er-modal-footer">
              <button id="offer-cancel-btn">Cancel</button>
            </div>
          </div>
        `;

        // Wire buttons
        const payBtn = modal.querySelector("#offer-pay-btn");
        const licenseBtn = modal.querySelector("#offer-license-btn");
        const cancelBtn = modal.querySelector("#offer-cancel-btn");

        if (payBtn) {
          payBtn.addEventListener("click", () => {
            // Launch PayPal checkout for this 24-hour pass
            launchFaceFilterPayPalCheckout(filterId, "pf_" + Date.now(), "order_" + Date.now());
            modal.remove();
            resolve(false);
          });
        }
        if (licenseBtn) {
          licenseBtn.addEventListener("click", () => {
            if (window.WEBZONEBW_LICENSE && typeof window.WEBZONEBW_LICENSE.openCheckout === "function") {
              window.WEBZONEBW_LICENSE.openCheckout();
            }
            modal.remove();
            resolve(false);
          });
        }
        if (cancelBtn) {
          cancelBtn.addEventListener("click", () => {
            modal.remove();
            resolve(false);
          });
        }

        document.body.appendChild(modal);
      };

      // Try server-side offer first, then fallback
      webzonebwApiFetch("/api/facefilter/offer/" + filterId)
        .then((r) => r.ok ? r.json() : null)
        .then((data) => renderModal(data))
        .catch(() => renderModal(null));
    });
  }

  // ==========================================================
  // CAMERA / PERMISSION SYSTEM
  // ==========================================================

  function showPermissionAlert(err) {
    if (!permissionAlertModal) {
      return;
    }

    const errorName = err ? err.name || "" : "";

    let title = "Camera Access Required";

    let badge = "Camera Access";

    let message =
      "WEBZONEBW ER Studio needs access to your <strong>camera</strong> to start the live Extended Reality experience.";

    let icon = "📷";

    // ======================================================
    // CAMERA PERMISSION DENIED
    // ======================================================

    if (
      errorName === "NotAllowedError" ||
      errorName === "PermissionDeniedError"
    ) {
      title = "Camera Permission Blocked";

      badge = "Access Denied";

      /*
       * Platform-aware guidance so mobile users are not
       * sent to Windows settings.
       */
      const isTouchDevice =
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.maxTouchPoints > 1 && /Mac/i.test(navigator.userAgent));

      if (isTouchDevice) {
        message =
          "Your browser blocked the camera for this site. Tap the <strong>lock / camera icon</strong> in the address bar (or open Safari/Chrome site settings), set <strong>Camera → Allow</strong>, then reload the page. On iOS also check Settings → Safari/Chrome → Camera.";
      } else {
        message =
          "Chrome has blocked the camera for this site (the camera icon with a red line in the address bar). Click that icon, choose <strong>Allow</strong>, then press <strong>Allow Camera Access</strong> here. Also check Windows Settings → Privacy &amp; security → Camera.";
      }

      icon = "🚫";

      // ======================================================
      // NO CAMERA FOUND
      // ======================================================
    } else if (
      errorName === "NotFoundError" ||
      errorName === "DevicesNotFoundError"
    ) {
      title = "No Camera Found";

      badge = "Camera Missing";

      message =
        "WEBZONEBW ER could not find a usable camera on this device. Check that your camera is connected and available.";

      icon = "📷";

      // ======================================================
      // CAMERA ALREADY IN USE
      // ======================================================
    } else if (
      errorName === "NotReadableError" ||
      errorName === "TrackStartError"
    ) {
      title = "Camera Is Busy";

      badge = "Device Busy";

      message =
        "Your camera appears to be in use by another application, browser tab, Zoom, Teams, Meet, or similar software. Close it and retry.";

      icon = "🔒";

      // ======================================================
      // CAMERA CONSTRAINT ERROR
      // ======================================================
    } else if (
      errorName === "OverconstrainedError" ||
      errorName === "ConstraintNotSatisfiedError"
    ) {
      title = "Camera Settings Unsupported";

      badge = "Constraint Error";

      message =
        "This device could not satisfy the requested camera settings. WEBZONEBW ER will retry using simpler mobile-compatible settings.";

      icon = "⚙️";

      // ======================================================
      // SECURITY / HTTPS ERROR
      // ======================================================
    } else if (errorName === "SecurityError") {
      title = "Camera Security Restriction";

      badge = "Security";

      message =
        "The browser blocked camera access because this page is not running in an allowed secure context. Use <strong>HTTPS</strong> or <strong>localhost</strong>.";

      icon = "🔐";

      // ======================================================
      // CAMERA STARTUP INTERRUPTED
      // ======================================================
    } else if (errorName === "AbortError") {
      title = "Camera Startup Interrupted";

      badge = "Retry Required";

      message =
        "The camera startup was interrupted by the browser or device. Please press <strong>Retry Camera</strong>.";

      icon = "🔄";

      // ======================================================
      // CAMERA API UNAVAILABLE
      // ======================================================
    } else if (errorName === "TypeError") {
      title = "Camera API Unavailable";

      badge = "Browser Support";

      message =
        "This browser could not initialize the camera interface. Please use a current browser and open WEBZONEBW ER through <strong>HTTPS</strong> or <strong>localhost</strong>.";

      icon = "🌐";

      // ======================================================
      // UNKNOWN CAMERA ERROR
      // ======================================================
    } else if (err) {
      title = "Camera Could Not Start";

      badge = "Camera Error";

      message =
        "WEBZONEBW ER could not start the device camera. Please check your camera permission and try again.";

      icon = "⚠️";
    }

    // ======================================================
    // UPDATE PERMISSION MODAL
    // ======================================================

    if (permAlertTitle) {
      permAlertTitle.textContent = title;
    }

    if (permAlertBadge) {
      permAlertBadge.textContent = badge;
    }

    if (permAlertMessage) {
      permAlertMessage.innerHTML = message;
    }

    if (permAlertIcon) {
      permAlertIcon.textContent = icon;
    }

    if (permAlertIconWrap) {
      permAlertIconWrap.classList.toggle("error", !!err);
    }

    // ======================================================
    // SHOW MODAL
    // ======================================================

    permissionAlertModal.classList.add("is-open");

    permissionAlertModal.style.display = "flex";
  }

  // ==========================================================
  // CLOSE CAMERA PERMISSION ALERT
  // ==========================================================

  function closePermissionAlert() {
    if (permissionAlertModal) {
      permissionAlertModal.classList.remove("is-open");

      permissionAlertModal.style.display = "none";
    }
  }

  window.closePermissionAlert = closePermissionAlert;

  // ==========================================================
  // CLOSE BUTTON
  // ==========================================================

  if (permAlertCloseBtn) {
    permAlertCloseBtn.addEventListener("click", closePermissionAlert);
  }

  if (permAllowBtn) {
    permAllowBtn.addEventListener("click", () => {
      closePermissionAlert();
      startCamera();
    });
  }

  if (permDismissBtn) {
    permDismissBtn.addEventListener("click", closePermissionAlert);
  }

  // ==========================================================
  // RETRY CAMERA
  // ==========================================================

  if (permRetryBtn) {
    permRetryBtn.addEventListener("click", () => {
      closePermissionAlert();

      setTimeout(() => {
        startCamera();
      }, 150);
    });
  }

  // ==========================================================
  // DEMO MODE
  // ==========================================================

  if (permDemoBtn) {
    permDemoBtn.addEventListener("click", () => {
      closePermissionAlert();

      startDemoMode();
    });
  }

  // ==========================================================
  // UPLOAD MODE
  // ==========================================================

  if (permUploadBtn) {
    permUploadBtn.addEventListener("click", () => {
      closePermissionAlert();

      if (modeUploadBtn) {
        modeUploadBtn.click();
      }
    });
  }

  function waitForCameraRelease(ms) {
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }

  async function queryCameraPermissionState() {
    try {
      if (navigator.permissions && navigator.permissions.query) {
        const status = await navigator.permissions.query({
          name: "camera",
        });

        return status.state || "unknown";
      }
    } catch (e) {
      /* Some browsers reject Permissions.query({ name: "camera" }). */
    }

    return "unknown";
  }

  function isFatalCameraError(err) {
    const name = err && err.name ? err.name : "";

    return (
      name === "NotAllowedError" ||
      name === "PermissionDeniedError" ||
      name === "SecurityError"
    );
  }

  async function pickCameraDeviceId(facingUser) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();

      const cameras = devices.filter((device) => device.kind === "videoinput");

      if (!cameras.length) {
        return null;
      }

      const frontCam = cameras.find((device) =>
        /front|user|face|integrated/i.test(device.label),
      );

      const rearCam = cameras.find((device) =>
        /back|rear|environment|world/i.test(device.label),
      );

      if (facingUser && frontCam) {
        return frontCam.deviceId;
      }

      if (!facingUser && rearCam) {
        return rearCam.deviceId;
      }

      if (!facingUser && cameras.length > 1) {
        return cameras[cameras.length - 1].deviceId;
      }

      return cameras[0].deviceId;
    } catch (e) {
      return null;
    }
  }

  async function requestCameraStream(facingUser) {
    const facingMode = facingUser ? "user" : "environment";

    const attempts = [
      {
        audio: false,
        video: {
          facingMode: {
            ideal: facingMode,
          },
          width: {
            ideal: 1280,
          },
          height: {
            ideal: 720,
          },
        },
      },
      {
        audio: false,
        video: {
          facingMode: facingMode,
        },
      },
    ];

    const deviceId = await pickCameraDeviceId(facingUser);

    if (deviceId) {
      attempts.push({
        audio: false,
        video: {
          deviceId: {
            ideal: deviceId,
          },
        },
      });
    }

    attempts.push({
      audio: false,
      video: true,
    });

    let lastError = null;

    for (let i = 0; i < attempts.length; i += 1) {
      try {
        return await navigator.mediaDevices.getUserMedia(attempts[i]);
      } catch (err) {
        lastError = err;

        if (isFatalCameraError(err)) {
          throw err;
        }

        console.warn(
          "[WEBZONE ER] Camera constraint attempt failed. Trying a simpler request.",
          err,
        );
      }
    }

    throw (
      lastError ||
      new Error(
        "Camera permission was granted, but no video track was returned.",
      )
    );
  }

  function attachLiveCameraFeed() {
    if (placeholder) {
      placeholder.style.display = "none";
    }

    canvas.style.display = "block";
    setCameraStageState("live");

    if (capturePhotoText) {
      capturePhotoText.textContent = "Capture Photo";
    }

    resizeProcessingCanvas(video.videoWidth || 640, video.videoHeight || 480);

    setImmersiveCameraMode(isERMobile() || isERTablet());

    video.dataset.facingMode = isFacingUser ? "user" : "environment";

    video.dataset.cameraMode = isFacingUser ? "front" : "back";

    canvas.classList.toggle("camera-mirrored", isFacingUser);

    video.classList.toggle("camera-mirrored", isFacingUser);

    setHighlightStep(6);

    startRenderLoop();

    // Detect camera capabilities (zoom, flash, resolution, switching)
    erDetectCameraCapabilities().then((caps) => {
      console.log("[WEBZONE ER] Camera capabilities:", caps);
      // Hide zoom button if hardware zoom unsupported
      const zoomBtn = document.getElementById("zoomLevelBtn");
      if (zoomBtn) {
        zoomBtn.style.display = caps.hasZoom ? "inline-block" : "none";
      }
      const flashBtn = document.getElementById("flashLightBtn");
      if (flashBtn) {
        flashBtn.style.display = caps.hasTorch ? "inline-block" : "none";
      }
    });

    // Listen for camera disconnection / reconnection
    erSetupDeviceChangeListener();

    console.log("[WEBZONE ER] Camera started successfully:", {
      width: video.videoWidth,
      height: video.videoHeight,
      facingMode: isFacingUser ? "user" : "environment",
    });
  }

  // ==========================================================
  // CAMERA STARTUP
  //
  // IMPORTANT:
  // Camera is requested independently from microphone.
  // This prevents a missing/blocked microphone from stopping
  // the WebZoneBW ER camera experience.
  // ==========================================================

  async function startCamera() {
    if (isCameraStarting) {
      return;
    }

    isCameraStarting = true;

    /*
     * SECURE CONTEXT CHECK
     * Camera / microphone require HTTPS or localhost.
     * If the user opened via plain HTTP (e.g. http://192.168.x.x:3000),
     * show a clear upgrade message instead of a silent error.
     */
    if (
      !window.isSecureContext &&
      location.hostname !== "localhost" &&
      location.hostname !== "127.0.0.1" &&
      location.hostname !== "::1"
    ) {
      isCameraStarting = false;

      const permModal = document.getElementById("permissionAlertModal");
      if (permModal) {
        const titleEl = permModal.querySelector(".perm-title, h3, h2");
        const descEl = permModal.querySelector(".perm-desc, p");
        if (titleEl) titleEl.textContent = "🔒 HTTPS Required";
        if (descEl)
          descEl.textContent =
            "Your browser blocks camera access on plain HTTP. " +
            "Open this page via https://" +
            location.host +
            "/er/ " +
            "or use localhost for local development.";
        permModal.style.display = "flex";
      } else {
        alert(
          "🔒 HTTPS Required for Camera\n\n" +
            "Your browser blocks camera/microphone access on plain HTTP.\n\n" +
            "✔ Open via: https://" +
            location.host +
            "/er/\n" +
            "✔ Or use: https://localhost:3443/er/ (for local dev)\n\n" +
            "This is a browser security requirement — not a site bug.",
        );
      }

      return;
    }

    studioMode = "camera";

    isDemoMode = false;

    if (modeCameraBtn) {
      modeCameraBtn.classList.add("active");
    }

    if (modeUploadBtn) {
      modeUploadBtn.classList.remove("active");
    }

    if (uploadDropzone) {
      uploadDropzone.style.display = "none";
    }

    setHighlightStep(4);

    closePermissionAlert();

    try {
      // Browser support check
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const unsupportedError = new Error(
          "Camera API is not available in this browser/context.",
        );

        unsupportedError.name = "SecurityError";

        throw unsupportedError;
      }

      // Secure context check.
      // localhost is allowed by modern browsers.
      if (
        !window.isSecureContext &&
        location.hostname !== "localhost" &&
        location.hostname !== "127.0.0.1" &&
        location.hostname !== "::1"
      ) {
        const securityError = new Error("Camera requires HTTPS or localhost.");

        securityError.name = "SecurityError";

        throw securityError;
      }

      const permissionState = await queryCameraPermissionState();

      if (permissionState === "denied") {
        const deniedError = new Error(
          "Camera permission is blocked in the browser.",
        );

        deniedError.name = "NotAllowedError";

        throw deniedError;
      }

      if (mediaStream) {
        mediaStream.getTracks().forEach((track) => track.stop());

        mediaStream = null;
      }

      if (video) {
        video.pause();
        video.srcObject = null;
      }
      setCameraStageState("idle");

      /*
       * Windows often keeps the webcam locked for a
       * short time after track.stop(). Requesting a
       * new stream immediately causes NotReadableError.
       */
      await waitForCameraRelease(280);

      mediaStream = await requestCameraStream(isFacingUser);

      // Verify an actual video track exists
      const videoTracks = mediaStream.getVideoTracks();

      if (!videoTracks || videoTracks.length === 0) {
        throw new Error(
          "Camera permission was granted, but no video track was returned.",
        );
      }

      setHighlightStep(5);

      video.setAttribute("playsinline", "true");
      video.setAttribute("webkit-playsinline", "true");
      video.muted = true;
      video.autoplay = true;
      video.playsInline = true;
      video.srcObject = mediaStream;

      // Video error / stall recovery — automatic recovery on media failure
      video.addEventListener("error", () => {
        console.warn("[WEBZONE ER] Video element error:", video.error?.message);
        erCancelCameraRecovery();
        erRecoverCamera();
      }, { once: true });
      video.addEventListener("stalled", () => {
        erCancelCameraRecovery();
        erRecoverCamera();
      }, { passive: true });

      isDemoMode = false;

      if (micStatusIndicator) {
        micStatusIndicator.style.display = "none";
      }

      video.onloadedmetadata = () => {
        attachLiveCameraFeed();
      };

      try {
        await video.play();
      } catch (playError) {
        console.warn(
          "[WEBZONE ER] video.play() was delayed by browser policy.",
          playError,
        );
      }

      if (video.readyState >= 2) {
        attachLiveCameraFeed();
      }
    } catch (err) {
      console.warn("[WEBZONE ER] Camera access error:", err);

      if (mediaStream) {
        mediaStream.getTracks().forEach((track) => track.stop());

        mediaStream = null;
      }

      if (micStatusIndicator) {
        micStatusIndicator.style.display = "none";
      }

      showPermissionAlert(err);
    } finally {
      isCameraStarting = false;
    }
  }

  window.webzoneStartERCamera = startCamera;

  // ==========================================================
  // DEMO MODE
  // ==========================================================

  function startDemoMode() {
    isDemoMode = true;

    setHighlightStep(5);

    stopCameraFeed();

    if (placeholder) {
      placeholder.style.display = "none";
    }

    if (capturePhotoText) {
      capturePhotoText.textContent = "Capture Preview";
    }

    canvas.style.display = "block";
    setCameraStageState("preview");

    resizeProcessingCanvas(640, 480);

    setHighlightStep(6);

    startRenderLoop();
  }

  // ==========================================================
  // STOP CAMERA
  // ==========================================================

  function stopCameraFeed() {
    erPerf.running = false;
    setCameraStageState("idle");

    erCancelCameraRecovery();

    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }

    setImmersiveCameraMode(false);

    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());

      mediaStream = null;
    }

    if (video) {
      video.pause();

      video.srcObject = null;
    }

    isDemoMode = false;

    if (capturePhotoText) {
      capturePhotoText.textContent = "Start Camera";
    }

    isFaceDetected = false;
    detectionMethod = "scanning";
    faceDetectionConfidence = 0;
    UnifiedFaceTracker.resetDetection();
  }

  // ==========================================================
  // PAGE CLEANUP — release camera stream when leaving the page
  // ==========================================================

  function releaseCameraOnUnload() {
    stopCameraFeed();
  }

  window.addEventListener("beforeunload", releaseCameraOnUnload, { passive: true });

  // ==========================================================
  // START BUTTON
  // ==========================================================

  if (startBtn) {
    startBtn.addEventListener("click", () => {
      setHighlightStep(3);

      setTimeout(() => {
        startCamera();
      }, 150);
    });
  }

  // ==========================================================
  // DEMO BUTTON
  // ==========================================================

  if (demoBtn) {
    demoBtn.addEventListener("click", () => {
      setHighlightStep(3);

      setTimeout(() => {
        startDemoMode();
      }, 150);
    });
  }

  // ==========================================================
  // STOP BUTTON
  // ==========================================================

  if (stopBtn) {
    stopBtn.addEventListener("click", () => {
      stopCameraFeed();

      if (animFrameId) {
        cancelAnimationFrame(animFrameId);

        animFrameId = null;
      }

      placeholder.style.display = "flex";

      canvas.style.display = "none";

      setHighlightStep(2);
    });
  }

  // ==========================================================
  // CAMERA FLIP
  // ==========================================================

  if (flipBtn) {
    flipBtn.addEventListener("click", async () => {
      await flipCamera();
    });
  }

  // ==========================================================
  // SNAPSHOT
  // ==========================================================

  if (snapBtn) {
    snapBtn.addEventListener("click", () => {
      if (!mediaStream && !isDemoMode && studioMode !== "upload") {
        startCamera();
        return;
      }

      if (!canvas) {
        return;
      }

      if (shutterFlashOverlay) {
        shutterFlashOverlay.classList.add("flash");

        setTimeout(() => {
          shutterFlashOverlay.classList.remove("flash");
        }, 120);
      }

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;

        if (AudioCtx) {
          const actx = new AudioCtx();

          const osc = actx.createOscillator();

          const gain = actx.createGain();

          osc.type = "sine";

          osc.frequency.setValueAtTime(800, actx.currentTime);

          osc.frequency.exponentialRampToValueAtTime(
            200,
            actx.currentTime + 0.08,
          );

          gain.gain.setValueAtTime(0.3, actx.currentTime);

          gain.gain.exponentialRampToValueAtTime(0.01, actx.currentTime + 0.08);

          osc.connect(gain);

          gain.connect(actx.destination);

          osc.start();

          osc.stop(actx.currentTime + 0.09);
        }
      } catch (e) {}

      captureSnapshot(canvas, currentFilter);
    });
  }
}

  // ==========================================================
  // CLOSE SNAPSHOT
  // ==========================================================

  // ==========================================================
  // BACKDROP CLICK HANDLERS (data-action, no inline JS)
  // ==========================================================

  document.addEventListener("click", (event) => {
    const target = event.target.closest("[data-action]");
    if (!target) return;

    const action = target.getAttribute("data-action");

    if (action === "close-permission-alert") {
      closePermissionAlert();
    }

  });

// ==========================================================
// CAMERA SETTINGS UI (mobile drawer) - appended from halloween.js
// ==========================================================

const mobileCameraSettingsBtn = document.getElementById("mobileCameraSettingsBtn");

const quickCameraSettingsBtn = document.getElementById("quickCameraSettingsBtn");

function setCameraSettingsOpen(open) {
    if (!cameraViewport) {
      return;
    }

    cameraViewport.classList.toggle("camera-settings-open", open);
    [mobileCameraSettingsBtn, quickCameraSettingsBtn].forEach((button) => {
      if (button) {
        button.setAttribute("aria-expanded", String(open));
      }
    });
  }

  if (mobileCameraSettingsBtn) {
    mobileCameraSettingsBtn.addEventListener("click", () => {
      setCameraSettingsOpen(!cameraViewport?.classList.contains("camera-settings-open"));
    });
  }

  if (quickCameraSettingsBtn) {
    quickCameraSettingsBtn.addEventListener("click", () => {
      cameraViewport?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
      if (window.innerWidth <= 860) {
        setCameraSettingsOpen(true);
      }
    });
  }

  document.querySelectorAll("#cameraSettingsDrawer button").forEach((button) => {
    button.addEventListener("click", () => setCameraSettingsOpen(false));
  });

  window.addEventListener("resize", () => {
    if (window.innerWidth > 860) {
      setCameraSettingsOpen(false);
    }
  });

  function toggleEffectsPanel() {
    if (!effectsPanel) {
      return;
    }

    setCameraSettingsOpen(false);
    effectsPanel.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "auto"
        : "smooth",
      block: "start",
    });
  }

  if (openAllEffectsBtn) {
    openAllEffectsBtn.addEventListener("click", toggleEffectsPanel);
  }

  if (mobileEffectsToggleBtn) {
    mobileEffectsToggleBtn.addEventListener("click", toggleEffectsPanel);
  }

  if (mobileEffectsBtn) {
    mobileEffectsBtn.addEventListener("click", () => {
      const lensesNavigation = document.querySelector('[data-er-nav="lenses"]');
      if (lensesNavigation) {
        lensesNavigation.click();
      } else {
        toggleEffectsPanel();
      }
    });
  }

  if (quickLensGalleryBtn && effectsPanel) {
    quickLensGalleryBtn.addEventListener("click", () => {
      effectsPanel.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });
    });
  }

  if (closeEffectsPanelBtn && effectsPanel) {
    closeEffectsPanelBtn.addEventListener("click", () => {
      if (window.innerWidth <= 1199) {
        cameraViewport?.scrollIntoView({
          behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
            ? "auto"
            : "smooth",
          block: "start",
        });
      }
    });
  }

  // ==========================================================
  // BACK TO CAMERA / UPLOADED PHOTO
  // ==========================================================

  const backToCameraBtn = document.getElementById("backToCameraBtn");

  if (backToCameraBtn && effectsPanel) {
    backToCameraBtn.addEventListener("click", () => {
      cameraViewport?.scrollIntoView({
        behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches
          ? "auto"
          : "smooth",
        block: "start",
      });

      if (video) {
        video.style.display = "block";
      }
      if (canvas) {
        canvas.style.display = "block";
      }
      if (capturePhotoText) {
        capturePhotoText.textContent = mediaStream || isDemoMode || studioMode === "upload"
          ? "Capture Photo"
          : "Start Camera";
      }
    });
  }

  // ==========================================================
  // HELP
  // ==========================================================

  const helpModalBtn = document.getElementById("helpModalBtn");

  if (helpModalBtn) {
    helpModalBtn.addEventListener("click", () => {
      const howToCard = document.querySelector(".how-to-use-card");

      if (howToCard) {
        howToCard.scrollIntoView({
          behavior: "smooth",
        });
      }

      showSwipeToast("❔", "Swipe left/right to change effects!");
    });
  }

  // ==========================================================
  // FILE UPLOAD
  // ==========================================================

  const fileInput = document.getElementById("fileInput");

  if (modeUploadBtn && fileInput) {
    modeUploadBtn.addEventListener("click", () => {
      fileInput.click();
    });

    fileInput.addEventListener("change", (e) => {
      if (e.target.files && e.target.files[0]) {
        handleUploadedFile(e.target.files[0]);

        studioMode = "upload";

        stopCameraFeed();
      }
    });
  }

  // ==========================================================
  // VIEW ALL CATALOG
  // ==========================================================

  const viewAllCatalogBtn = document.getElementById("viewAllCatalogBtn");

  if (viewAllCatalogBtn) {
    viewAllCatalogBtn.addEventListener("click", () => {
      applySmartCategory("all");

      showSwipeToast("⊞", "Showing all 30+ Effects");
    });
  }

  // ==========================================================
  // FLOATING CAMERA BUTTONS
  // ==========================================================

  if (flipBtnFloating) {
    flipBtnFloating.addEventListener("click", () => {
      if (flipBtn) {
        flipBtn.click();
      } else if (window.flipCamera) {
        window.flipCamera();
      }
    });
  }

  if (studioLightBtnFloating) {
    studioLightBtnFloating.addEventListener("click", () => {
      if (studioLightBtn) {
        studioLightBtn.click();

        studioLightBtnFloating.classList.toggle("active", isStudioLightEnabled);
      }
    });
  }

  if (autoHdBtnFloating) {
    autoHdBtnFloating.classList.toggle("active", isAutoHdEnabled);

    autoHdBtnFloating.addEventListener("click", () => {
      isAutoHdEnabled = !isAutoHdEnabled;

      if (autoHdBtn) {
        autoHdBtn.classList.toggle("active", isAutoHdEnabled);
      }

      autoHdBtnFloating.classList.toggle("active", isAutoHdEnabled);
      showSwipeToast("✨", isAutoHdEnabled ? "Auto-HD ON" : "Auto-HD OFF");
    });
  }

  if (faceHudToggleFloating) {
    faceHudToggleFloating.addEventListener("click", () => {
      showFaceHud = !showFaceHud;

      faceHudToggleFloating.classList.toggle("active", showFaceHud);

      if (faceHudToggle) {
        faceHudToggle.classList.toggle("active", showFaceHud);
      }

      showSwipeToast(
        "👤",
        showFaceHud ? "Face Reticle ON" : "Face Reticle OFF",
      );
    });
  }

  // ==========================================================
  // FILTER BUTTONS
  // ==========================================================

  filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      selectFilter(btn.dataset.filter);
    });
  });

  // ==========================================================
  // CAMERA / PERMISSION SYSTEM
  // ==========================================================

function showPermissionAlert(err) {
    if (!permissionAlertModal) {
      return;
    }

    const errorName = err ? err.name || "" : "";

    let title = "Camera Access Required";

    let badge = "Camera Access";

    let message =
      "WEBZONEBW ER Studio needs access to your <strong>camera</strong> to start the live Extended Reality experience.";

    let icon = "📷";

    // ======================================================
    // CAMERA PERMISSION DENIED
    // ======================================================

    if (
      errorName === "NotAllowedError" ||
      errorName === "PermissionDeniedError"
    ) {
      title = "Camera Permission Blocked";

      badge = "Access Denied";

      /*
       * Platform-aware guidance so mobile users are not
       * sent to Windows settings.
       */
      const isTouchDevice =
        /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) ||
        (navigator.maxTouchPoints > 1 && /Mac/i.test(navigator.userAgent));

      if (isTouchDevice) {
        message =
          "Your browser blocked the camera for this site. Tap the <strong>lock / camera icon</strong> in the address bar (or open Safari/Chrome site settings), set <strong>Camera → Allow</strong>, then reload the page. On iOS also check Settings → Safari/Chrome → Camera.";
      } else {
        message =
          "Chrome has blocked the camera for this site (the camera icon with a red line in the address bar). Click that icon, choose <strong>Allow</strong>, then press <strong>Allow Camera Access</strong> here. Also check Windows Settings → Privacy &amp; security → Camera.";
      }

      icon = "🚫";

      // ======================================================
      // NO CAMERA FOUND
      // ======================================================
    } else if (
      errorName === "NotFoundError" ||
      errorName === "DevicesNotFoundError"
    ) {
      title = "No Camera Found";

      badge = "Camera Missing";

      message =
        "WEBZONEBW ER could not find a usable camera on this device. Check that your camera is connected and available.";

      icon = "📷";

      // ======================================================
      // CAMERA ALREADY IN USE
      // ======================================================
    } else if (
      errorName === "NotReadableError" ||
      errorName === "TrackStartError"
    ) {
      title = "Camera Is Busy";

      badge = "Device Busy";

      message =
        "Your camera appears to be in use by another application, browser tab, Zoom, Teams, Meet, or similar software. Close it and retry.";

      icon = "🔒";

      // ======================================================
      // CAMERA CONSTRAINT ERROR
      // ======================================================
    } else if (
      errorName === "OverconstrainedError" ||
      errorName === "ConstraintNotSatisfiedError"
    ) {
      title = "Camera Settings Unsupported";

      badge = "Constraint Error";

      message =
        "This device could not satisfy the requested camera settings. WEBZONEBW ER will retry using simpler mobile-compatible settings.";

      icon = "⚙️";

      // ======================================================
      // SECURITY / HTTPS ERROR
      // ======================================================
    } else if (errorName === "SecurityError") {
      title = "Camera Security Restriction";

      badge = "Security";

      message =
        "The browser blocked camera access because this page is not running in an allowed secure context. Use <strong>HTTPS</strong> or <strong>localhost</strong>.";

      icon = "🔐";

      // ======================================================
      // CAMERA STARTUP INTERRUPTED
      // ======================================================
    } else if (errorName === "AbortError") {
      title = "Camera Startup Interrupted";

      badge = "Retry Required";

      message =
        "The camera startup was interrupted by the browser or device. Please press <strong>Retry Camera</strong>.";

      icon = "🔄";

      // ======================================================
      // CAMERA API UNAVAILABLE
      // ======================================================
    } else if (errorName === "TypeError") {
      title = "Camera API Unavailable";

      badge = "Browser Support";

      message =
        "This browser could not initialize the camera interface. Please use a current browser and open WEBZONEBW ER through <strong>HTTPS</strong> or <strong>localhost</strong>.";

      icon = "🌐";

      // ======================================================
      // UNKNOWN CAMERA ERROR
      // ======================================================
    } else if (err) {
      title = "Camera Could Not Start";

      badge = "Camera Error";

      message =
        "WEBZONEBW ER could not start the device camera. Please check your camera permission and try again.";

      icon = "⚠️";
    }

    // ======================================================
    // UPDATE PERMISSION MODAL
    // ======================================================

    if (permAlertTitle) {
      permAlertTitle.textContent = title;
    }

    if (permAlertBadge) {
      permAlertBadge.textContent = badge;
    }

    if (permAlertMessage) {
      permAlertMessage.innerHTML = message;
    }

    if (permAlertIcon) {
      permAlertIcon.textContent = icon;
    }

    if (permAlertIconWrap) {
      permAlertIconWrap.classList.toggle("error", !!err);
    }

    // ======================================================
    // SHOW MODAL
    // ======================================================

    permissionAlertModal.classList.add("is-open");

    permissionAlertModal.style.display = "flex";
  }

  // ==========================================================
  // CLOSE CAMERA PERMISSION ALERT
  // ==========================================================

  function closePermissionAlert() {
    if (permissionAlertModal) {
      permissionAlertModal.classList.remove("is-open");

      permissionAlertModal.style.display = "none";
    }
  }

  window.closePermissionAlert = closePermissionAlert;

  // ==========================================================
  // CLOSE BUTTON
  // ==========================================================

  if (permAlertCloseBtn) {
    permAlertCloseBtn.addEventListener("click", closePermissionAlert);
  }

  if (permAllowBtn) {
    permAllowBtn.addEventListener("click", () => {
      closePermissionAlert();
      startCamera();
    });
  }

  if (permDismissBtn) {
    permDismissBtn.addEventListener("click", closePermissionAlert);
  }

  // ==========================================================
  // RETRY CAMERA
  // ==========================================================

  if (permRetryBtn) {
    permRetryBtn.addEventListener("click", () => {
      closePermissionAlert();

      setTimeout(() => {
        startCamera();
      }, 150);
    });
  }

  // ==========================================================
  // DEMO MODE
  // ==========================================================

  if (permDemoBtn) {
    permDemoBtn.addEventListener("click", () => {
      closePermissionAlert();

      startDemoMode();
    });
  }

  // ==========================================================
  // UPLOAD MODE
  // ==========================================================

  if (permUploadBtn) {
    permUploadBtn.addEventListener("click", () => {
      closePermissionAlert();

      if (modeUploadBtn) {
        modeUploadBtn.click();
      }
    });
  }

  function waitForCameraRelease(ms) {
    return new Promise((resolve) => {
      window.setTimeout(resolve, ms);
    });
  }

  async function queryCameraPermissionState() {
    try {
      if (navigator.permissions && navigator.permissions.query) {
        const status = await navigator.permissions.query({
          name: "camera",
        });

        return status.state || "unknown";
      }
    } catch (e) {
      /* Some browsers reject Permissions.query({ name: "camera" }). */
    }

    return "unknown";
  }

  function isFatalCameraError(err) {
    const name = err && err.name ? err.name : "";

    return (
      name === "NotAllowedError" ||
      name === "PermissionDeniedError" ||
      name === "SecurityError"
    );
  }

  async function pickCameraDeviceId(facingUser) {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();

      const cameras = devices.filter((device) => device.kind === "videoinput");

      if (!cameras.length) {
        return null;
      }

      const frontCam = cameras.find((device) =>
        /front|user|face|integrated/i.test(device.label),
      );

      const rearCam = cameras.find((device) =>
        /back|rear|environment|world/i.test(device.label),
      );

      if (facingUser && frontCam) {
        return frontCam.deviceId;
      }

      if (!facingUser && rearCam) {
        return rearCam.deviceId;
      }

      if (!facingUser && cameras.length > 1) {
        return cameras[cameras.length - 1].deviceId;
      }

      return cameras[0].deviceId;
    } catch (e) {
      return null;
    }
  }

  async function requestCameraStream(facingUser) {
    const facingMode = facingUser ? "user" : "environment";

    const attempts = [
      {
        audio: false,
        video: {
          facingMode: {
            ideal: facingMode,
          },
          width: {
            ideal: 1280,
          },
          height: {
            ideal: 720,
          },
        },
      },
      {
        audio: false,
        video: {
          facingMode: facingMode,
        },
      },
    ];

    const deviceId = await pickCameraDeviceId(facingUser);

    if (deviceId) {
      attempts.push({
        audio: false,
        video: {
          deviceId: {
            ideal: deviceId,
          },
        },
      });
    }

    attempts.push({
      audio: false,
      video: true,
    });

    let lastError = null;

    for (let i = 0; i < attempts.length; i += 1) {
      try {
        return await navigator.mediaDevices.getUserMedia(attempts[i]);
      } catch (err) {
        lastError = err;

        if (isFatalCameraError(err)) {
          throw err;
        }

        console.warn(
          "[WEBZONE ER] Camera constraint attempt failed. Trying a simpler request.",
          err,
        );
      }
    }

    throw (
      lastError ||
      new Error(
        "Camera permission was granted, but no video track was returned.",
      )
    );
  }

  function attachLiveCameraFeed() {
    if (placeholder) {
      placeholder.style.display = "none";
    }

    canvas.style.display = "block";
    setCameraStageState("live");

    if (capturePhotoText) {
      capturePhotoText.textContent = "Capture Photo";
    }

    resizeProcessingCanvas(video.videoWidth || 640, video.videoHeight || 480);

    setImmersiveCameraMode(isERMobile() || isERTablet());

    video.dataset.facingMode = isFacingUser ? "user" : "environment";

    video.dataset.cameraMode = isFacingUser ? "front" : "back";

    canvas.classList.toggle("camera-mirrored", isFacingUser);

    video.classList.toggle("camera-mirrored", isFacingUser);

    setHighlightStep(6);

    startRenderLoop();

    // Detect camera capabilities (zoom, flash, resolution, switching)
    erDetectCameraCapabilities().then((caps) => {
      console.log("[WEBZONE ER] Camera capabilities:", caps);
      // Hide zoom button if hardware zoom unsupported
      const zoomBtn = document.getElementById("zoomLevelBtn");
      if (zoomBtn) {
        zoomBtn.style.display = caps.hasZoom ? "inline-block" : "none";
      }
      const flashBtn = document.getElementById("flashLightBtn");
      if (flashBtn) {
        flashBtn.style.display = caps.hasTorch ? "inline-block" : "none";
      }
    });

    // Listen for camera disconnection / reconnection
    erSetupDeviceChangeListener();

    console.log("[WEBZONE ER] Camera started successfully:", {
      width: video.videoWidth,
      height: video.videoHeight,
      facingMode: isFacingUser ? "user" : "environment",
    });
  }

  // ==========================================================
  // CAMERA STARTUP
  //
  // IMPORTANT:
  // Camera is requested independently from microphone.
  // This prevents a missing/blocked microphone from stopping
  // the WebZoneBW ER camera experience.
  // ==========================================================

  async function startCamera() {
    if (isCameraStarting) {
      return;
    }

    isCameraStarting = true;

    /*
     * SECURE CONTEXT CHECK
     * Camera / microphone require HTTPS or localhost.
     * If the user opened via plain HTTP (e.g. http://192.168.x.x:3000),
     * show a clear upgrade message instead of a silent error.
     */
    if (
      !window.isSecureContext &&
      location.hostname !== "localhost" &&
      location.hostname !== "127.0.0.1" &&
      location.hostname !== "::1"
    ) {
      isCameraStarting = false;

      const permModal = document.getElementById("permissionAlertModal");
      if (permModal) {
        const titleEl = permModal.querySelector(".perm-title, h3, h2");
        const descEl = permModal.querySelector(".perm-desc, p");
        if (titleEl) titleEl.textContent = "🔒 HTTPS Required";
        if (descEl)
          descEl.textContent =
            "Your browser blocks camera access on plain HTTP. " +
            "Open this page via https://" +
            location.host +
            "/er/ " +
            "or use localhost for local development.";
        permModal.style.display = "flex";
      } else {
        alert(
          "🔒 HTTPS Required for Camera\n\n" +
            "Your browser blocks camera/microphone access on plain HTTP.\n\n" +
            "✔ Open via: https://" +
            location.host +
            "/er/\n" +
            "✔ Or use: https://localhost:3443/er/ (for local dev)\n\n" +
            "This is a browser security requirement — not a site bug.",
        );
      }

      return;
    }

    studioMode = "camera";

    isDemoMode = false;

    if (modeCameraBtn) {
      modeCameraBtn.classList.add("active");
    }

    if (modeUploadBtn) {
      modeUploadBtn.classList.remove("active");
    }

    if (uploadDropzone) {
      uploadDropzone.style.display = "none";
    }

    setHighlightStep(4);

    closePermissionAlert();

    try {
      // Browser support check
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        const unsupportedError = new Error(
          "Camera API is not available in this browser/context.",
        );

        unsupportedError.name = "SecurityError";

        throw unsupportedError;
      }

      // Secure context check.
      // localhost is allowed by modern browsers.
      if (
        !window.isSecureContext &&
        location.hostname !== "localhost" &&
        location.hostname !== "127.0.0.1" &&
        location.hostname !== "::1"
      ) {
        const securityError = new Error("Camera requires HTTPS or localhost.");

        securityError.name = "SecurityError";

        throw securityError;
      }

      const permissionState = await queryCameraPermissionState();

      if (permissionState === "denied") {
        const deniedError = new Error(
          "Camera permission is blocked in the browser.",
        );

        deniedError.name = "NotAllowedError";

        throw deniedError;
      }

      if (mediaStream) {
        mediaStream.getTracks().forEach((track) => track.stop());

        mediaStream = null;
      }

      if (video) {
        video.pause();
        video.srcObject = null;
      }
      setCameraStageState("idle");

      /*
       * Windows often keeps the webcam locked for a
       * short time after track.stop(). Requesting a
       * new stream immediately causes NotReadableError.
       */
      await waitForCameraRelease(280);

      mediaStream = await requestCameraStream(isFacingUser);

      // Verify an actual video track exists
      const videoTracks = mediaStream.getVideoTracks();

      if (!videoTracks || videoTracks.length === 0) {
        throw new Error(
          "Camera permission was granted, but no video track was returned.",
        );
      }

      setHighlightStep(5);

      video.setAttribute("playsinline", "true");
      video.setAttribute("webkit-playsinline", "true");
      video.muted = true;
      video.autoplay = true;
      video.playsInline = true;
      video.srcObject = mediaStream;

      // Video error / stall recovery — automatic recovery on media failure
      video.addEventListener("error", () => {
        console.warn("[WEBZONE ER] Video element error:", video.error?.message);
        erCancelCameraRecovery();
        erRecoverCamera();
      }, { once: true });
      video.addEventListener("stalled", () => {
        erCancelCameraRecovery();
        erRecoverCamera();
      }, { passive: true });

      isDemoMode = false;

      if (micStatusIndicator) {
        micStatusIndicator.style.display = "none";
      }

      video.onloadedmetadata = () => {
        attachLiveCameraFeed();
      };

      try {
        await video.play();
      } catch (playError) {
        console.warn(
          "[WEBZONE ER] video.play() was delayed by browser policy.",
          playError,
        );
      }

      if (video.readyState >= 2) {
        attachLiveCameraFeed();
      }
    } catch (err) {
      console.warn("[WEBZONE ER] Camera access error:", err);

      if (mediaStream) {
        mediaStream.getTracks().forEach((track) => track.stop());

        mediaStream = null;
      }

      if (micStatusIndicator) {
        micStatusIndicator.style.display = "none";
      }

      showPermissionAlert(err);
    } finally {
      isCameraStarting = false;
    }
  }

  window.webzoneStartERCamera = startCamera;

  // ==========================================================
  // DEMO MODE
  // ==========================================================

  function startDemoMode() {
    isDemoMode = true;

    setHighlightStep(5);

    stopCameraFeed();

    if (placeholder) {
      placeholder.style.display = "none";
    }

    if (capturePhotoText) {
      capturePhotoText.textContent = "Capture Preview";
    }

    canvas.style.display = "block";
    setCameraStageState("preview");

    resizeProcessingCanvas(640, 480);

    setHighlightStep(6);

    startRenderLoop();
  }

  // ==========================================================
  // STOP CAMERA
  // ==========================================================

  function stopCameraFeed() {
    erPerf.running = false;
    setCameraStageState("idle");

    erCancelCameraRecovery();

    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
      animFrameId = null;
    }

    setImmersiveCameraMode(false);

    if (mediaStream) {
      mediaStream.getTracks().forEach((track) => track.stop());

      mediaStream = null;
    }

    if (video) {
      video.pause();

      video.srcObject = null;
    }

    isDemoMode = false;

    if (capturePhotoText) {
      capturePhotoText.textContent = "Start Camera";
    }

    isFaceDetected = false;
    detectionMethod = "scanning";
    faceDetectionConfidence = 0;
    UnifiedFaceTracker.resetDetection();
  }

  // ==========================================================
  // PAGE CLEANUP — release camera stream when leaving the page
  // ==========================================================

  function releaseCameraOnUnload() {
    stopCameraFeed();
  }

  window.addEventListener("beforeunload", releaseCameraOnUnload, { passive: true });

  // ==========================================================
  // START BUTTON
  // ==========================================================

  if (startBtn) {
    startBtn.addEventListener("click", () => {
      setHighlightStep(3);

      setTimeout(() => {
        startCamera();
      }, 150);
    });
  }

  // ==========================================================
  // DEMO BUTTON
  // ==========================================================

  if (demoBtn) {
    demoBtn.addEventListener("click", () => {
      setHighlightStep(3);

      setTimeout(() => {
        startDemoMode();
      }, 150);
    });
  }

  // ==========================================================
  // STOP BUTTON
  // ==========================================================

  if (stopBtn) {
    stopBtn.addEventListener("click", () => {
      stopCameraFeed();

      if (animFrameId) {
        cancelAnimationFrame(animFrameId);

        animFrameId = null;
      }

      placeholder.style.display = "flex";

      canvas.style.display = "none";

      setHighlightStep(2);
    });
  }

  // ==========================================================
  // CAMERA FLIP
  // ==========================================================

  if (flipBtn) {
    flipBtn.addEventListener("click", async () => {
      await flipCamera();
    });
  }

  // ==========================================================
  // SNAPSHOT
  // ==========================================================

  if (snapBtn) {
    snapBtn.addEventListener("click", () => {
      if (!mediaStream && !isDemoMode && studioMode !== "upload") {
        startCamera();
        return;
      }

      if (!canvas) {
        return;
      }

      if (shutterFlashOverlay) {
        shutterFlashOverlay.classList.add("flash");

        setTimeout(() => {
          shutterFlashOverlay.classList.remove("flash");
        }, 120);
      }

      try {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;

        if (AudioCtx) {
          const actx = new AudioCtx();

          const osc = actx.createOscillator();

          const gain = actx.createGain();

          osc.type = "sine";

          osc.frequency.setValueAtTime(800, actx.currentTime);

          osc.frequency.exponentialRampToValueAtTime(
            200,
            actx.currentTime + 0.08,
          );

          gain.gain.setValueAtTime(0.3, actx.currentTime);

          gain.gain.exponentialRampToValueAtTime(0.01, actx.currentTime + 0.08);

          osc.connect(gain);

          gain.connect(actx.destination);

          osc.start();

          osc.stop(actx.currentTime + 0.09);
        }
      } catch (e) {}

      captureSnapshot(canvas, currentFilter);
    });
  }