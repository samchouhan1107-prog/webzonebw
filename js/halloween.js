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
  const startBtn = document.getElementById("startExperienceBtn");
  const demoBtn = document.getElementById("startDemoBtn");
  const stopBtn = document.getElementById("stopExperienceBtn");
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
  // Levels: 0.1x, 1.0x, 2.0x. Uses optical zoom via MediaTrackConstraints
  // when the hardware reports a zoom range, and falls back to a CSS transform
  // (digital zoom) on the video element for levels outside that range so the
  // 0.1x / 1.0x / 2.0x cycle behaves consistently on every device.
  async function erSetZoomLevel(level) {
    if (!mediaStream) return false;
    const caps = erCameraCapabilities;
    const requested = Math.max(0.1, Number(level) || 1.0);
    const clampedOptical = caps.hasZoom
      ? Math.max(caps.minZoom, Math.min(caps.maxZoom, requested))
      : 1.0;

    erCurrentZoom = requested;

    // Try optical zoom first (hardware-supported range only).
    let opticalOk = false;
    if (caps.hasZoom && clampedOptical >= caps.minZoom && clampedOptical <= caps.maxZoom) {
      const tracks = mediaStream.getVideoTracks();
      for (const track of tracks) {
        try {
          await track.applyConstraints({ advanced: [{ zoom: clampedOptical }] });
          opticalOk = true;
        } catch (e) {
          console.warn("[WEBZONE ER] Zoom applyConstraints failed:", e);
        }
      }
    }

    // Digital zoom fallback: scale the video element so 0.1x (wide) and
    // 2.0x (tele) feel consistent even when the camera has no optical zoom.
    const video = document.getElementById("cameraVideo");
    if (video) {
      const scale = caps.hasZoom && opticalOk ? 1.0 : requested;
      video.style.transformOrigin = "center center";
      video.style.transform = `scale(${scale})`;
      video.style.willChange = "transform";
    }

    const zoomBtn = document.getElementById("zoomLevelText");
    if (zoomBtn) zoomBtn.textContent = requested.toFixed(1) + "x";
    showSwipeToast("🔍", "Zoom " + requested.toFixed(1) + "x");
    return true;
  }

  // Cycle through zoom levels: 0.1x → 1.0x → 2.0x → 0.1x
  async function erCycleZoom() {
    await erDetectCameraCapabilities();

    let next;
    if (erCurrentZoom <= 0.1) {
      next = 1.0;
    } else if (erCurrentZoom <= 1.0) {
      next = 2.0;
    } else {
      next = 0.1;
    }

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
  function initializeStudio() {
    console.log('[WEBZONE ER] Initializing studio...');
    
    // Set up event listeners
    setupCameraEventListeners();
    
    // Set initial filter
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
    const mCtx = UnifiedFaceTracker.analysisCtx;
    if (!mCtx || isDemoMode || video.readyState < 2) {
      return;
    }

    try {
      mCtx.drawImage(video, 0, 0, 48, 36);

      const frame = mCtx.getImageData(0, 0, 48, 36).data;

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
    if (!file || !file.type || !file.type.startsWith("image/")) {
      showSwipeToast("⚠️", "Please select a valid image file (PNG, JPG, WebP, GIF)");
      return;
    }
    const maxBytes = 25 * 1024 * 1024;
    if (file.size > maxBytes) {
      showSwipeToast("⚠️", "Image is larger than 25 MB — please choose a smaller file");
      return;
    }

    const reader = new FileReader();

    reader.onerror = () => {
      showSwipeToast("⚠️", "Could not read the selected image file");
    };

    reader.onload = (event) => {
      const img = new Image();

      img.onerror = () => {
        showSwipeToast("⚠️", "Selected file could not be decoded as an image");
      };

      img.onload = () => {
        uploadedImage = img;
        studioMode = "upload";
        renderUploadedImage();
        showSwipeToast("🖼️", "Photo loaded — pick a lens or adjust Strength");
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

    if (capturePhotoText) {
      capturePhotoText.textContent = "Capture Photo";
    }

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
    const eliteAuto = document.getElementById("eliteAutoEnhance");
    const eliteRange = document.getElementById("eliteStrengthRange");
    const eliteVal = document.getElementById("eliteStrengthValue");
    const pct = Math.round(studioState.strength * 100);
    if (tE) tE.checked = studioState.effectEnabled;
    if (tA) tA.checked = studioState.animationEnabled;
    if (tB) tB.checked = studioState.backgroundEnabled;
    if (sR) sR.value = pct;
    if (sL) sL.textContent = pct + "%";
    if (eliteAuto) eliteAuto.checked = isAutoHdEnabled;
    if (eliteRange) eliteRange.value = pct;
    if (eliteVal) eliteVal.textContent = pct + "%";
  }

  function erResetAllStudioFilters() {
    studioState = {
      ...studioState,
      effectEnabled: true,
      animationEnabled: true,
      backgroundEnabled: true,
      strength: 0.75,
      selectedFilter: "cartoon"
    };
    isAutoHdEnabled = true;
    isStudioLightEnabled = true;
    erStoreCameraPreferences();
    [autoHdBtn, autoHdBtnFloating].forEach((btn) => {
      if (btn) btn.classList.toggle("active", isAutoHdEnabled);
    });
    teardownStudioEnvironment();
    selectFilter("cartoon");
    erSyncStudioControlsUI();
    showSwipeToast("↺", "Studio Reset");
  }

  function erBindStudioControls() {
    const tE = document.getElementById("erToggleEffect");
    const tA = document.getElementById("erToggleAnimation");
    const tB = document.getElementById("erToggleBackground");
    const sR = document.getElementById("erStrengthRange");
    const rB = document.getElementById("erResetStudioBtn");
    const eliteAuto = document.getElementById("eliteAutoEnhance");
    const eliteRange = document.getElementById("eliteStrengthRange");
    const eliteReset = document.getElementById("eliteResetBtn");
    const copyLinkBtn = document.getElementById("copyLensLinkBtn");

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
      rB.addEventListener("click", erResetAllStudioFilters);
    }

    // Active ER Studio toolbar controls (er/index.html)
    if (eliteAuto && eliteAuto.dataset.erBound !== "1") {
      eliteAuto.dataset.erBound = "1";
      eliteAuto.addEventListener("change", () => {
        isAutoHdEnabled = eliteAuto.checked;
        [autoHdBtn, autoHdBtnFloating].forEach((btn) => {
          if (btn) btn.classList.toggle("active", isAutoHdEnabled);
        });
        erStoreCameraPreferences();
        showSwipeToast("✨", isAutoHdEnabled ? "Auto Enhance ON" : "Auto Enhance OFF");
      });
    }
    if (eliteRange && eliteRange.dataset.erBound !== "1") {
      eliteRange.dataset.erBound = "1";
      eliteRange.addEventListener("input", () => {
        erSetStrength(eliteRange.value / 100);
        erSyncStudioControlsUI();
      });
    }
    if (eliteReset && eliteReset.dataset.erBound !== "1") {
      eliteReset.dataset.erBound = "1";
      eliteReset.addEventListener("click", erResetAllStudioFilters);
    }
    if (copyLinkBtn && copyLinkBtn.dataset.erBound !== "1") {
      copyLinkBtn.dataset.erBound = "1";
      copyLinkBtn.addEventListener("click", () => {
        const shareUrl = new URL(window.location.origin + window.location.pathname);
        shareUrl.searchParams.set("filter", currentFilter || "cartoon");
        const text = shareUrl.toString();
        const done = () => {
          const orig = copyLinkBtn.innerHTML;
          copyLinkBtn.innerHTML = "✅";
          showSwipeToast("🔗", "Lens link copied");
          setTimeout(() => { copyLinkBtn.innerHTML = orig; }, 1400);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done).catch(() => {
            showSwipeToast("🔗", text);
          });
        } else {
          showSwipeToast("🔗", "Copy URL from address bar");
        }
      });
    }

    // Apply ?filter= URL parameter once if valid
    try {
      const urlFilter = new URLSearchParams(window.location.search).get("filter");
      if (urlFilter && !window.__erUrlFilterApplied && allFilterConfigs.some((f) => f.id === urlFilter)) {
        window.__erUrlFilterApplied = true;
        selectFilter(urlFilter);
      }
    } catch (e) {}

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

    /* Track recently used lens (persisted in localStorage by studio UI). */
    if (window.WEBZONEBW_STUDIO_UI && typeof window.WEBZONEBW_STUDIO_UI.addToRecentlyUsed === "function") {
      window.WEBZONEBW_STUDIO_UI.addToRecentlyUsed(filterName);
    }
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
              <div>
                <span class="er-badge-category">🎁 UNLOCK FILTER</span>
                <h2 id="offer-title">${filterConfig.name}</h2>
              </div>
              <button class="er-modal-close" id="offerCloseBtn" aria-label="Close offer">&times;</button>
            </div>
            <div class="er-modal-body">
              <div style="text-align: center; margin-bottom: 20px;">
                <div style="font-size: 3.5rem; margin-bottom: 12px;">${filterConfig.icon}</div>
                <h3 style="margin: 0 0 6px 0;">Unlock ${filterConfig.name}</h3>
                <p style="color: var(--text-muted); margin: 0; font-size: 0.9rem;">Choose an option below to unlock this creative filter:</p>
              </div>

              <!-- Instant License Key / Promo Code Activation Box -->
              <div class="offer-license-box" style="background: rgba(6, 182, 212, 0.08); border: 1px dashed rgba(6, 182, 212, 0.4); border-radius: 10px; padding: 14px; margin-bottom: 20px; text-align: left;">
                <div style="font-weight: 600; font-size: 0.92rem; color: var(--brand-cyan, #06b6d4); margin-bottom: 6px;">
                  🔑 Have a License Key or Promo Code?
                </div>
                <p style="font-size: 0.82rem; color: var(--text-muted, #94a3b8); margin: 0 0 10px 0;">
                  Enter your key (e.g. SFEWO5DESDF or WZB-ER-...) or promo code to unlock all filters:
                </p>
                <div style="display: flex; gap: 8px;">
                  <input type="text" id="offerLicenseInput" class="email-input" placeholder="e.g. SFEWO5DESDF or HALLOWEEN2026" style="flex: 1; padding: 8px 12px; border-radius: 6px; border: 1px solid var(--border-color, #374151); background: rgba(0,0,0,0.25); color: var(--text-heading, #fff); font-size: 0.88rem;" autocomplete="off" spellcheck="false" />
                  <button type="button" class="btn btn-primary" id="offerActivateKeyBtn" style="padding: 8px 16px; font-size: 0.88rem; white-space: nowrap;">Unlock</button>
                </div>
                <div id="offerKeyFeedback" style="display: none; font-size: 0.82rem; margin-top: 8px; font-weight: 600;"></div>
              </div>

              <div style="background: var(--surface-hover, #f9fafb); border-radius: 12px; padding: 16px; margin-bottom: 20px;">
                <h4 style="margin: 0 0 12px 0;">24-Hour Pass Option</h4>
                <div style="display: grid; gap: 8px; font-size: 0.9rem;">
                  <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span>Price:</span>
                    <span style="font-weight: 600; font-size: 1.1rem; color: var(--text-heading, #fff);">$${priceLabel} USD</span>
                  </div>
                  <div style="display: flex; justify-content: space-between; align-items: center;">
                    <span>Duration:</span>
                    <span style="font-weight: 600;">${durationLabel} full access</span>
                  </div>
                </div>
                <p id="offerRefundPolicy" style="font-size: 0.8rem; color: var(--text-muted, #94a3b8); margin: 12px 0 0;"></p>
              </div>

              <div id="offerProcessing" class="processing-state" style="display: none;">
                <div class="processing-content">
                  <div class="er-spinner large"></div>
                  <div class="processing-text">Processing your request...</div>
                  <div class="processing-subtext">Redirecting to PayPal checkout</div>
                </div>
              </div>

              <div id="offerSuccess" class="success-state" style="display: none;">
                <div class="success-content">
                  <div class="success-icon">✅</div>
                  <div class="success-text">Payment Successful!</div>
                  <div class="success-subtext">Your 24-hour access has been activated.</div>
                </div>
              </div>

              <div id="offerError" class="error-state" style="display: none;">
                <div class="error-content">
                  <div class="error-icon">❌</div>
                  <div class="error-text">Payment Failed</div>
                  <div class="error-subtext" id="offerErrorDetails">Please try again.</div>
                </div>
              </div>
            </div>
            <div class="modal-actions" style="display: flex; gap: 10px; flex-wrap: wrap; justify-content: flex-end;">
              <button type="button" class="btn btn-secondary" id="offerCancelBtn">Cancel</button>
              <button type="button" class="btn btn-secondary" id="offerLifetimeBtn" style="color: var(--brand-cyan, #06b6d4);">Lifetime License ($5.99)</button>
              <button type="button" class="btn btn-primary" id="offerPurchaseBtn">Get ${durationLabel} Pass ($${priceLabel})</button>
            </div>
          </div>
        `;

        document.body.appendChild(modal);
        modal.querySelector("#offerRefundPolicy").textContent = refundPolicy;

        // Event listeners
        const close = () => {
          modal.remove();
          resolve();
        };

        modal.querySelector("#offerCloseBtn").addEventListener("click", close);
        modal.querySelector("#offerCancelBtn").addEventListener("click", close);
        modal.addEventListener("click", (e) => {
          if (e.target === modal) close();
        });

        // Lifetime Upgrade button handler
        const lifetimeBtn = modal.querySelector("#offerLifetimeBtn");
        if (lifetimeBtn) {
          lifetimeBtn.addEventListener("click", () => {
            close();
            if (window.WEBZONEBW_LICENSE && typeof window.WEBZONEBW_LICENSE.openCheckout === "function") {
              window.WEBZONEBW_LICENSE.openCheckout();
            }
          });
        }

        // License Key / Promo Code activation handler
        const keyInput = modal.querySelector("#offerLicenseInput");
        const activateBtn = modal.querySelector("#offerActivateKeyBtn");
        const feedback = modal.querySelector("#offerKeyFeedback");

        const handleActivate = () => {
          const codeVal = (keyInput.value || "").trim();
          if (!codeVal) {
            feedback.textContent = "Please enter your license key or promo code.";
            feedback.style.color = "#ef4444";
            feedback.style.display = "block";
            keyInput.focus();
            return;
          }

          activateBtn.disabled = true;
          activateBtn.textContent = "Unlocking...";
          feedback.style.display = "none";

          if (window.WEBZONEBW_LICENSE && typeof window.WEBZONEBW_LICENSE.activateManualKey === "function") {
            window.WEBZONEBW_LICENSE.activateManualKey(codeVal).then((res) => {
              activateBtn.disabled = false;
              activateBtn.textContent = "Unlock";

              if (res && res.valid) {
                feedback.textContent = res.message || "💎 Unlocked successfully!";
                feedback.style.color = "#10b981";
                feedback.style.display = "block";
                setTimeout(() => {
                  close();
                  selectFilter(filterId);
                }, 700);
              } else {
                feedback.textContent = (res && res.message) || "Invalid key. Please check and try again.";
                feedback.style.color = "#ef4444";
                feedback.style.display = "block";
              }
            }).catch((err) => {
              activateBtn.disabled = false;
              activateBtn.textContent = "Unlock";
              feedback.textContent = err.message || "Activation request failed.";
              feedback.style.color = "#ef4444";
              feedback.style.display = "block";
            });
          } else {
            activateBtn.disabled = false;
            activateBtn.textContent = "Unlock";
            feedback.textContent = "License module unavailable.";
            feedback.style.color = "#ef4444";
            feedback.style.display = "block";
          }
        };

        if (activateBtn) activateBtn.addEventListener("click", handleActivate);
        if (keyInput) {
          keyInput.addEventListener("keydown", (e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              handleActivate();
            }
          });
        }

        const purchaseBtn = modal.querySelector("#offerPurchaseBtn");
        const processing = modal.querySelector("#offerProcessing");
        const success = modal.querySelector("#offerSuccess");
        const error = modal.querySelector("#offerError");
        const errorDetails = modal.querySelector("#offerErrorDetails");

        // Direct purchase handler - no email input required
        purchaseBtn.addEventListener("click", async () => {
          processing.style.display = "block";
          error.style.display = "none";
          success.style.display = "none";
          purchaseBtn.disabled = true;

          try {
            let session = await initializeUserSession();
            if (!session || !session.success) {
              throw new Error("Failed to create user session");
            }

            const response = await webzonebwApiFetch(`/api/facefilter/${filterId}/purchase`, {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                userId: session.userId,
                userEmail: session.userEmail
              })
            });

            const purchaseData = await response.json();

            if (!purchaseData.success) {
              throw new Error(purchaseData.error || "Failed to create purchase");
            }

            window.currentFaceFilterPurchase = {
              purchaseId: purchaseData.purchaseId,
              filterId: filterId,
              userEmail: session.userEmail,
              userId: session.userId
            };

            close();

            setTimeout(() => {
              launchFaceFilterPayPalCheckout(
                filterId,
                purchaseData.purchaseId,
                purchaseData.paypalOrderId
              );
            }, 500);

          } catch (error) {
            console.error("[WEBZONEBW FACEFILTER] Purchase creation failed:", error);
            errorDetails.textContent = "Failed to create purchase. Please try again.";
            error.style.display = "block";
            processing.style.display = "none";
            purchaseBtn.disabled = false;
          }
        });
      };

      webzonebwApiFetch(`/api/facefilter/${filterId}/offer`)
        .then(response => response.json())
        .then(offerData => {
          if (offerData && offerData.success) {
            renderModal(offerData);
          } else {
            renderModal(null);
          }
        })
        .catch(error => {
          console.warn("[WEBZONEBW FACEFILTER] Offer retrieval failed, using fallback:", error);
          renderModal(null);
        });
    });
  }

  // ==========================================================
  // ARROW BUTTONS FOR SLIDE CONTROLLER
  // ==========================================================

  if (slidePrevBtn) {
    slidePrevBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      slidePrev();
    });
  }

  if (slideNextBtn) {
    slideNextBtn.addEventListener("click", (e) => {
      e.stopPropagation();
      slideNext();
    });
  }

  if (slideCurrentInfo) {
    slideCurrentInfo.addEventListener("click", () => {
      if (toggleDrawerBtn) {
        toggleDrawerBtn.click();
      }
    });
  }

  // ==========================================================
  // FINGERTIP TOUCH SWIPE GESTURES
  // MOBILE + DESKTOP DRAG
  // ==========================================================

  let touchStartX = 0;
  let touchStartY = 0;
  let touchEndX = 0;
  let touchEndY = 0;
  let isSwiping = false;

  function handleSwipeGesture() {
    const deltaX = touchEndX - touchStartX;

    const deltaY = touchEndY - touchStartY;

    const minSwipeDistance = 35;

    if (
      Math.abs(deltaX) > Math.abs(deltaY) &&
      Math.abs(deltaX) > minSwipeDistance
    ) {
      if (deltaX < 0) {
        slideNext();
      } else {
        slidePrev();
      }
    }
  }

  const swipeTargets = [cameraViewport, canvas, touchSlideController].filter(
    Boolean,
  );

  swipeTargets.forEach((el) => {
    // Mobile touch start
    el.addEventListener(
      "touchstart",
      (e) => {
        if (!e.touches || e.touches.length === 0) {
          return;
        }

        touchStartX = e.touches[0].clientX;

        touchStartY = e.touches[0].clientY;

        touchEndX = touchStartX;

        touchEndY = touchStartY;

        isSwiping = true;
      },
      { passive: true },
    );

    // Mobile touch move
    el.addEventListener(
      "touchmove",
      (e) => {
        if (!isSwiping || !e.touches || e.touches.length === 0) {
          return;
        }

        touchEndX = e.touches[0].clientX;

        touchEndY = e.touches[0].clientY;
      },
      { passive: true },
    );

    // Mobile touch end
    el.addEventListener("touchend", () => {
      if (!isSwiping) {
        return;
      }

      isSwiping = false;

      handleSwipeGesture();
    });

    // Desktop mouse drag
    el.addEventListener("mousedown", (e) => {
      if (e.target.closest("button") || e.target.closest("input")) {
        return;
      }

      touchStartX = e.clientX;

      touchStartY = e.clientY;

      touchEndX = touchStartX;

      touchEndY = touchStartY;

      isSwiping = true;
    });

    el.addEventListener("mousemove", (e) => {
      if (!isSwiping) {
        return;
      }

      touchEndX = e.clientX;

      touchEndY = e.clientY;
    });

    el.addEventListener("mouseup", () => {
      if (!isSwiping) {
        return;
      }

      isSwiping = false;

      handleSwipeGesture();
    });
  });

  // ==========================================================
  // KEYBOARD ARROW CONTROLS
  // ==========================================================

  window.addEventListener("keydown", (e) => {
    if (document.activeElement && document.activeElement.tagName === "INPUT") {
      return;
    }

    if (e.key === "ArrowLeft") {
      slidePrev();
    }

    if (e.key === "ArrowRight") {
      slideNext();
    }

    if ((e.key === "r" || e.key === "R") && randomFilterBtn) {
      randomFilterBtn.click();
    }
  });

  // ==========================================================
  // RANDOM FILTER
  // ==========================================================

  if (randomFilterBtn) {
    randomFilterBtn.addEventListener("click", () => {
      const options = getCuratedFilterConfigs().filter((f) => f.id !== currentFilter);

      const chosen =
        options[Math.floor(Math.random() * options.length)] ||
        allFilterConfigs[0];

      randomFilterBtn.style.transform = "scale(0.92) rotate(15deg)";

      setTimeout(() => {
        randomFilterBtn.style.transform = "";
      }, 250);

      selectFilter(chosen.id);
    });
  }

  // ==========================================================
  // EXISTING LENS CAROUSEL
  // ==========================================================

  if (snapLensBubbles.length > 0) {
    snapLensBubbles.forEach((bubble) => {
      bubble.addEventListener("click", () => {
        const targetFilter = bubble.dataset.filter;

        if (targetFilter === "random") {
          if (randomFilterBtn) {
            randomFilterBtn.click();
          }
        } else if (targetFilter) {
          selectFilter(targetFilter);
        }
      });
    });
  }

  // ==========================================================
  // REDESIGNED ER LENS BUBBLES
  // ==========================================================

  const erLensBubbles = document.querySelectorAll(".er-lens-bubble");

  if (erLensBubbles.length > 0) {
    erLensBubbles.forEach((bubble) => {
      bubble.addEventListener("click", () => {
        const targetFilter = bubble.dataset.filter;

        if (!targetFilter) {
          return;
        }

        selectFilter(targetFilter);

        erLensBubbles.forEach((b) => b.classList.remove("active"));

        bubble.classList.add("active");
      });
    });
  }

  // ==========================================================
  // MOBILE LENS TOUCH / POINTER CONTROLLER
  // ==========================================================
  if (snapLensTrack) {
    snapLensTrack.style.touchAction = "pan-x";

    let lensTouchX = 0;
    let lensTouchY = 0;
    let lensDragging = false;

    snapLensTrack.addEventListener(
      "pointerdown",
      (event) => {
        lensTouchX = event.clientX;
        lensTouchY = event.clientY;
        lensDragging = false;
        try {
          snapLensTrack.setPointerCapture(event.pointerId);
        } catch (_) {}
      },
      { passive: true },
    );

    snapLensTrack.addEventListener(
      "pointermove",
      (event) => {
        if (
          Math.abs(event.clientX - lensTouchX) > 12 ||
          Math.abs(event.clientY - lensTouchY) > 12
        ) {
          lensDragging = true;
        }
      },
      { passive: true },
    );

    snapLensTrack.addEventListener(
      "pointerup",
      (event) => {
        const dx = event.clientX - lensTouchX;
        const dy = event.clientY - lensTouchY;
        if (Math.abs(dx) > Math.abs(dy) && Math.abs(dx) > 40) {
          snapLensTrack.scrollBy({
            left: dx < 0 ? 220 : -220,
            behavior: "smooth",
          });
        }
        lensDragging = false;
      },
      { passive: true },
    );
  }

  // ==========================================================
  // CAROUSEL ARROW NAVIGATION
  // ==========================================================

  const lensArrowLeft = document.getElementById("lensArrowLeft");
  const lensArrowRight = document.getElementById("lensArrowRight");

  function setupCarouselArrows(track, arrowLeft, arrowRight, scrollAmount) {
    if (!track || !arrowLeft || !arrowRight) return;

    function updateArrowVisibility() {
      const maxScroll = track.scrollWidth - track.clientWidth;
      const atStart = track.scrollLeft <= 4;
      const atEnd = track.scrollLeft >= maxScroll - 4;
      const hasOverflow = maxScroll > 8;

      const wrap =
        track.closest(".er-lens-carousel-wrap") || track.parentElement;
      if (wrap) {
        wrap.classList.toggle("has-overflow", hasOverflow);
      }

      arrowLeft.style.opacity = atStart ? "0" : "0.85";
      arrowLeft.style.pointerEvents = atStart ? "none" : "auto";
      arrowRight.style.opacity = atEnd ? "0" : "0.85";
      arrowRight.style.pointerEvents = atEnd ? "none" : "auto";
    }

    arrowLeft.addEventListener("click", () => {
      track.scrollBy({ left: -scrollAmount, behavior: "smooth" });
      setTimeout(updateArrowVisibility, 350);
    });

    arrowRight.addEventListener("click", () => {
      track.scrollBy({ left: scrollAmount, behavior: "smooth" });
      setTimeout(updateArrowVisibility, 350);
    });

    track.addEventListener("scroll", updateArrowVisibility, { passive: true });

    updateArrowVisibility();
    setTimeout(updateArrowVisibility, 500);
    window.addEventListener("resize", updateArrowVisibility);
  }

  setupCarouselArrows(snapLensTrack, lensArrowLeft, lensArrowRight, 200);

  // ==========================================================
  // EFFECT CARDS
  // ==========================================================

  const effectCards = document.querySelectorAll(".effect-card");

  effectCards.forEach((card) => {
    card.addEventListener("click", () => {
      const filter = card.dataset.filter;

      if (!filter) {
        return;
      }

      selectFilter(filter);
    });
  });

  // ==========================================================
  // CATEGORY FILTER PILLS
  // ==========================================================

  const catPills = document.querySelectorAll(".cat-pill");

  catPills.forEach((pill) => {
    pill.addEventListener("click", () => {
      applySmartCategory(pill.dataset.cat);
    });
  });

  // ==========================================================
  // SMART CATEGORY RIBBON TABS (DESKTOP + MOBILE)
  // ==========================================================

  const smartCatBtns = document.querySelectorAll(".smart-cat-btn");

  function applySmartCategory(cat) {
    if (!cat) return;

    activeSmartCategory = cat;

    // Sync smart ribbon tabs
    smartCatBtns.forEach((btn) => {
      btn.classList.toggle("active", btn.dataset.smartCat === cat);
      btn.setAttribute("aria-pressed", btn.dataset.smartCat === cat ? "true" : "false");
    });

    // Sync effects-panel pills
    catPills.forEach((pill) => {
      pill.classList.toggle("active", pill.dataset.cat === cat);
      pill.setAttribute("aria-pressed", pill.dataset.cat === cat ? "true" : "false");
    });

    // Filter the effects panel cards
    effectCards.forEach((card) => {
      const cardCats = (card.dataset.cat || "").toLowerCase();

      // "smart" and "all" show every card
      const show = cat === "all" || cat === "smart" || cardCats.includes(cat);

      card.style.display = show ? "flex" : "none";
    });

    document.querySelectorAll(".lens-category-group").forEach((group) => {
      const groupCategory = group.dataset.category;
      group.style.display =
        cat === "all" || cat === "smart" || groupCategory === cat ? "" : "none";
    });

    renderSmartLensTrack();
    updateSmartInventoryUI();
  }

  smartCatBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      applySmartCategory(btn.dataset.smartCat);
    });
  });

  // Initial render so the carousel and badges are live
  renderSmartLensTrack();
  updateSmartInventoryUI();

  // ==========================================================
  // SEARCH EFFECTS
  // ==========================================================

  const effectsSearchInput = document.getElementById("effectsSearchInput");

  if (effectsSearchInput) {
    effectsSearchInput.addEventListener("input", (e) => {
      const query = (e.target.value || "").toLowerCase().trim();

      // If search is empty, restore category filter
      if (!query) {
        applySmartCategory(activeSmartCategory);
        return;
      }

      effectCards.forEach((card) => {
        const cardCats = (card.dataset.cat || "").toLowerCase();

        // First check category match
        const categoryMatch =
          activeSmartCategory === "all" ||
          activeSmartCategory === "smart" ||
          cardCats.includes(activeSmartCategory);

        if (!categoryMatch) {
          card.style.display = "none";
          return;
        }

        const name =
          card.querySelector(".effect-name")?.textContent?.toLowerCase() || "";

        const filter = (card.dataset.filter || "").toLowerCase();

        if (
          name.includes(query) ||
          filter.includes(query) ||
          cardCats.includes(query)
        ) {
          card.style.display = "flex";
        } else {
          card.style.display = "none";
        }
      });

      document.querySelectorAll(".lens-category-group").forEach((group) => {
        const hasVisibleEffect = Array.from(group.querySelectorAll(".effect-card"))
          .some((card) => card.style.display !== "none");
        group.style.display = hasVisibleEffect ? "" : "none";
      });
    });

    // Search clear button
    const effectsSearchClear = document.getElementById("effectsSearchClear");
    if (effectsSearchClear && effectsSearchInput) {
      effectsSearchClear.addEventListener("click", () => {
        effectsSearchInput.value = "";
        effectsSearchInput.dispatchEvent(new Event("input", { bubbles: true }));
        effectsSearchInput.focus();
      });
    }

    // Show/hide clear button based on input value
    effectsSearchInput.addEventListener("input", () => {
      if (effectsSearchClear) {
        effectsSearchClear.style.display =
          effectsSearchInput.value.trim().length > 0 ? "inline-block" : "none";
      }
    });
  }

  // ==========================================================
  // ZOOM LEVEL
  // ==========================================================

  const zoomLevelBtn = document.getElementById("zoomLevelBtn");

  const zoomLevelText = document.getElementById("zoomLevelText");

  if (zoomLevelBtn && zoomLevelText) {
    zoomLevelBtn.addEventListener("click", async () => {
      await erCycleZoom();
    });
  }

  // ==========================================================
  // FULLSCREEN
  // ==========================================================

  const fullscreenBtn = document.getElementById("fullscreenBtn");

  if (fullscreenBtn && cameraViewport) {
    fullscreenBtn.addEventListener("click", () => {
      if (!document.fullscreenElement) {
        cameraViewport.requestFullscreen?.().catch((err) => console.warn(err));
      } else {
        document.exitFullscreen?.().catch((err) => console.warn(err));
      }
    });
  }

  // ==========================================================
  // FLASH / STUDIO LIGHT
  // ==========================================================

  const flashLightBtn = document.getElementById("flashLightBtn");

  if (flashLightBtn) {
    flashLightBtn.classList.toggle("active", isStudioLightEnabled);
    flashLightBtn.setAttribute("aria-pressed", String(isStudioLightEnabled));
    flashLightBtn.addEventListener("click", async () => {
      // Try hardware torch first; fall back to studio-light UI toggle
      const torchOk = await erToggleFlash();
      if (!torchOk && !erCameraCapabilities.hasTorch) {
        isStudioLightEnabled = !isStudioLightEnabled;
        flashLightBtn.classList.toggle("active", isStudioLightEnabled);
        flashLightBtn.setAttribute("aria-pressed", String(isStudioLightEnabled));
        erStoreCameraPreferences();
        showSwipeToast(
          "⚡",
          isStudioLightEnabled ? "Studio Light ON" : "Studio Light OFF",
        );
      }
    });
  }

  // ==========================================================
  // FACE MESH / TRACKING TOGGLE
  // ==========================================================

  const toggleFaceMeshBtn = document.getElementById("toggleFaceMeshBtn");
  const mobileFaceDetectionBtn = document.getElementById("mobileFaceDetectionBtn");
  const quickFaceDetectionBtn = document.getElementById("quickFaceDetectionBtn");
  const faceTrackingButtons = [
    toggleFaceMeshBtn,
    mobileFaceDetectionBtn,
    quickFaceDetectionBtn,
  ].filter(Boolean);

  function syncFaceTrackingButtons() {
    faceTrackingButtons.forEach((button) => {
      button.classList.toggle("active", isFaceTrackingEnabled);
      button.setAttribute("aria-pressed", String(isFaceTrackingEnabled));
    });
  }

  syncFaceTrackingButtons();

  faceTrackingButtons.forEach((button) => {
    button.addEventListener("click", () => {
      isFaceTrackingEnabled = !isFaceTrackingEnabled;
      syncFaceTrackingButtons();
      erStoreCameraPreferences();

      if (!isFaceTrackingEnabled) {
        UnifiedFaceTracker.disable();
      }

      updateSmartInventoryUI();

      showSwipeToast(
        "👤",
        isFaceTrackingEnabled ? "Face Tracking ON" : "Face Tracking OFF",
      );
    });
  });

  // ==========================================================
  // MOBILE SIDEBAR
  // ==========================================================

  const sidebarToggleBtn = document.getElementById("sidebarToggleBtn");

  const mainSidebar = document.getElementById("mainSidebar");

  function closeSidebar() {
    if (!mainSidebar) return;
    mainSidebar.classList.remove("open");
    mainSidebar.setAttribute("aria-hidden", "true");
    document.body.classList.remove("sidebar-open");
    document.body.classList.remove("webzone-scroll-lock");
    document.body.style.position = "";
    const bd = document.getElementById("sidebarBackdrop");
    if (bd) bd.remove();
    if (sidebarToggleBtn) {
      sidebarToggleBtn.classList.remove("is-active");
      sidebarToggleBtn.setAttribute("aria-expanded", "false");
    }
  }

  function openSidebar() {
    if (!mainSidebar) return;
    let bd = document.getElementById("sidebarBackdrop");
    if (!bd) {
      bd = document.createElement("div");
      bd.id = "sidebarBackdrop";
      bd.className = "sidebar-backdrop";
      bd.setAttribute("aria-hidden", "true");
      document.body.appendChild(bd);
      bd.addEventListener("click", closeSidebar);
    }
    mainSidebar.classList.add("open");
    mainSidebar.setAttribute("aria-hidden", "false");
    document.body.classList.add("sidebar-open");
    document.body.classList.add("webzone-scroll-lock");
    document.body.style.position = "relative";
    if (sidebarToggleBtn) {
      sidebarToggleBtn.classList.add("is-active");
      sidebarToggleBtn.setAttribute("aria-expanded", "true");
    }
  }

  function toggleSidebar() {
    if (!mainSidebar) return;
    if (mainSidebar.classList.contains("open")) {
      closeSidebar();
    } else {
      openSidebar();
    }
  }

  if (sidebarToggleBtn && mainSidebar) {
    sidebarToggleBtn.addEventListener("click", toggleSidebar);
  }

  /* Close sidebar when a nav link is tapped */
  if (mainSidebar) {
    mainSidebar.querySelectorAll("a").forEach(function (link) {
      link.addEventListener("click", closeSidebar);
    });
  }

  /* Close sidebar on Escape */
  document.addEventListener("keydown", function (e) {
    if (e.key === "Escape") {
      if (mainSidebar && mainSidebar.classList.contains("open")) {
        closeSidebar();
        e.stopPropagation();
      }
    }
  });

  // ==========================================================
  // EFFECTS DRAWER
  // ==========================================================

  const openAllEffectsBtn = document.getElementById("openAllEffectsBtn");

  const effectsPanel = document.getElementById("effectsPanel");

  const closeEffectsPanelBtn = document.getElementById("closeEffectsPanelBtn");
  const mobileCameraSettingsBtn = document.getElementById("mobileCameraSettingsBtn");
  const quickCameraSettingsBtn = document.getElementById("quickCameraSettingsBtn");
  const quickLensGalleryBtn = document.getElementById("quickLensGalleryBtn");
  const mobileEffectsBtn = document.getElementById("mobileEffectsBtn");

  const mobileEffectsToggleBtn = document.getElementById(
    "mobileEffectsToggleBtn",
  );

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

      // Ensure the camera/video/canvas is visible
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
        const selectedFile = e.target.files[0];
        stopCameraFeed();
        handleUploadedFile(selectedFile);
        e.target.value = "";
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

    if (permRetryBtn) {
      permRetryBtn.style.display = err ? "inline-flex" : "none";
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
  window.addEventListener("pagehide", (event) => {
    if (!event.persisted) {
      stopCameraFeed();
    }
  }, { passive: true });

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
  // TEST MODE / EXPLORE SAMPLE IMAGES
  // (button + listener registered near the top of the file)
  // ==========================================================

  // ==========================================================
  // VIDEO RECORDING (MediaRecorder on the live effects canvas)
  // Records exactly what the pipeline renders — camera +
  // applied pose/VR/filter overlay — as a .webm download.
  // Premium feature: requires a verified ER Studio license.
  // ==========================================================

  const recordVideoBtn = document.getElementById("recordVideoBtn");
  const recordVideoIcon = document.getElementById("recordVideoIcon");
  const recordVideoText = document.getElementById("recordVideoText");

  let mediaRecorder = null;
  let recordedChunks = [];
  let isRecording = false;
  let recordingStream = null;

  function setRecordVideoButtonState(recording) {
    if (!recordVideoBtn) return;
    recordVideoBtn.classList.toggle("recording", recording);
    recordVideoBtn.setAttribute("aria-pressed", String(recording));
    recordVideoBtn.setAttribute("aria-label", recording ? "Stop Recording" : "Record Video");
    recordVideoBtn.title = recording ? "Stop Recording" : "Record Video with Live Effects";
    if (recordVideoIcon) recordVideoIcon.textContent = recording ? "⏹" : "⏺";
    if (recordVideoText) recordVideoText.textContent = recording ? "Stop Recording" : "Record Video";
  }

  function stopVideoRecording() {
    if (mediaRecorder && mediaRecorder.state !== "inactive") {
      mediaRecorder.stop();
    }
  }

  function toggleVideoRecording() {
    if (isRecording) {
      stopVideoRecording();
      return;
    }

    if (!isUserPremium()) {
      showSwipeToast("🔒", "Video Recording is Premium!");

      if (
        window.WEBZONEBW_LICENSE &&
        typeof window.WEBZONEBW_LICENSE.openCheckout === "function"
      ) {
        window.WEBZONEBW_LICENSE.openCheckout();
      } else {
        alert(
          "⏺ Video recording is a Premium feature.\n\nUnlock it with the WebZoneBW ER Studio Premium license ($5.99 USD).",
        );
      }

      return;
    }

    const MediaRecorderCtor = window.MediaRecorder;
    if (
      !canvas ||
      typeof canvas.captureStream !== "function" ||
      typeof MediaRecorderCtor !== "function"
    ) {
      showSwipeToast("⚠️", "Video recording not supported here");
      return;
    }

    if (!mediaStream && !isDemoMode && studioMode !== "upload") {
      startCamera();
      return;
    }

    try {
      recordedChunks = [];

      recordingStream = canvas.captureStream(30);

      const supportedMimeTypes = [
        "video/webm;codecs=vp9",
        "video/webm;codecs=vp8",
        "video/webm",
      ];
      const mimeType = typeof MediaRecorderCtor.isTypeSupported === "function"
        ? supportedMimeTypes.find((type) => MediaRecorderCtor.isTypeSupported(type))
        : "";
      const recorderOptions = { videoBitsPerSecond: 4200000 };
      if (mimeType) recorderOptions.mimeType = mimeType;

      mediaRecorder = new MediaRecorderCtor(recordingStream, recorderOptions);

      mediaRecorder.ondataavailable = (event) => {
        if (event.data && event.data.size > 0) {
          recordedChunks.push(event.data);
        }
      };

      mediaRecorder.onerror = (event) => {
        console.warn("[WEBZONE ER] MediaRecorder error:", event && event.error ? event.error : event);
        isRecording = false;
        setRecordVideoButtonState(false);
        if (recordingStream) {
          recordingStream.getTracks().forEach((t) => t.stop());
          recordingStream = null;
        }
        showSwipeToast("⚠️", "Recording failed — please try again");
      };

      mediaRecorder.onstop = () => {
        isRecording = false;

        setRecordVideoButtonState(false);

        if (recordingStream) {
          recordingStream.getTracks().forEach((t) => t.stop());

          recordingStream = null;
        }

        if (!recordedChunks.length) return;

        const blob = new Blob(recordedChunks, {
          type: mediaRecorder.mimeType || recordedChunks[0].type || "video/webm",
        });

        const url = URL.createObjectURL(blob);

        const a = document.createElement("a");

        a.href = url;

        a.download = `webzonebw-er-${currentFilter}-${Date.now()}.webm`;

        document.body.appendChild(a);

        a.click();

        a.remove();

        setTimeout(() => URL.revokeObjectURL(url), 5000);

        showSwipeToast("✅", "Video saved with effects!");
      };

      mediaRecorder.start(250);

      isRecording = true;

      setRecordVideoButtonState(true);

      showSwipeToast("⏺", "Recording video with effects...");
    } catch (err) {
      console.warn("[WEBZONE ER] Video recording failed:", err);
      isRecording = false;
      setRecordVideoButtonState(false);
      if (recordingStream) {
        recordingStream.getTracks().forEach((track) => track.stop());
        recordingStream = null;
      }
      mediaRecorder = null;

      showSwipeToast("⚠️", "Could not start recording");
    }
  }

  if (recordVideoBtn) {
    recordVideoBtn.addEventListener("click", toggleVideoRecording);
  }

  // Stop recording if the camera feed stops
  const originalStopCameraFeed = stopCameraFeed;

  stopCameraFeed = function () {
    if (isRecording) {
      stopVideoRecording();
    }

    originalStopCameraFeed();
  };

  // ==========================================================
  // LICENSE STATUS CHIP (Premium state UI)
  // ==========================================================

  const licenseChip = document.getElementById("erLicenseChip");
  const licenseChipIcon = document.getElementById("erLicenseChipIcon");
  const licenseChipText = document.getElementById("erLicenseChipText");
  const licenseChipBtn = document.getElementById("erLicenseChipBtn");

  function updateLicenseChip() {
    const premium = isUserPremium();

    const pending =
      window.WEBZONEBW_LICENSE &&
      typeof window.WEBZONEBW_LICENSE.isVerifying === "function" &&
      window.WEBZONEBW_LICENSE.isVerifying();

    if (licenseChip) {
      licenseChip.classList.toggle("licensed", premium);
      licenseChip.classList.toggle("verifying", !!pending && !premium);
    }

    if (licenseChipIcon) {
      licenseChipIcon.textContent = premium ? "💎" : pending ? "⏳" : "🔒";
    }

    if (licenseChipText) {
      licenseChipText.textContent = premium
        ? "Premium active — all premium lenses unlocked"
        : pending
          ? "Verifying license..."
          : "One-time $5.99 lifetime license unlocks VR scenes, 3D pose tracking, and premium lenses";
    }

    if (licenseChipBtn) {
      licenseChipBtn.textContent = premium ? "✓ License Active" : "View $5.99 Offer";
      licenseChipBtn.disabled = false;
    }

    document.querySelectorAll(".effect-card[data-premium='true']").forEach((card) => {
      const badge = card.querySelector(".effect-access-badge");
      card.classList.toggle("is-unlocked", premium);
      card.classList.toggle("is-locked", !premium);
      if (badge) badge.textContent = premium ? "Premium · Unlocked" : "Premium · Locked";
    });
  }

  if (licenseChipBtn) {
    licenseChipBtn.addEventListener("click", () => {
      if (
        window.WEBZONEBW_LICENSE &&
        typeof window.WEBZONEBW_LICENSE.openCheckout === "function"
      ) {
        window.WEBZONEBW_LICENSE.openCheckout();
      }
    });
  }

  if (
    window.WEBZONEBW_LICENSE &&
    typeof window.WEBZONEBW_LICENSE.onStateChange === "function"
  ) {
    window.WEBZONEBW_LICENSE.onStateChange(updateLicenseChip);
  }

  updateLicenseChip();
  setTimeout(updateLicenseChip, 2500);

  // ==========================================================
  // CAMERA DEVICE SUPPORT VERIFICATION
  // ==========================================================

  function updateCameraVerify(status, message) {
    const verify = document.getElementById("erCamVerify");
    const dot = document.querySelector(".er-verify-dot");
    const text = document.getElementById("erCamVerifyText");

    if (!verify || !text) return;

    verify.className = "er-cam-verify";
    text.textContent = message;

    if (status === "ok") {
      verify.classList.add("er-cam-verify--ok");
      if (dot) dot.style.background = "#22c55e";
    } else if (status === "denied") {
      verify.classList.add("er-cam-verify--denied");
      if (dot) dot.style.background = "#ef4444";
    } else if (status === "unsupported") {
      verify.classList.add("er-cam-verify--unsupported");
      if (dot) dot.style.background = "#f59e0b";
    } else {
      verify.classList.add("er-cam-verify--unsupported");
      if (dot) dot.style.background = "#f59e0b";
    }
  }

  async function verifyCameraSupport() {
    const verify = document.getElementById("erCamVerify");
    const text = document.getElementById("erCamVerifyText");
    if (!verify) return;

    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      updateCameraVerify("unsupported", "Camera not supported in this browser");
      return;
    }

    if (!window.isSecureContext &&
        location.hostname !== "localhost" &&
        location.hostname !== "127.0.0.1" &&
        location.hostname !== "::1") {
      updateCameraVerify("denied", "Camera requires HTTPS or localhost");
      return;
    }

    try {
      if (navigator.permissions && typeof navigator.permissions.query === "function") {
        const state = await navigator.permissions.query({ name: "camera" });
        if (state.state === "denied") {
          updateCameraVerify("denied", "Camera permission blocked");
        } else if (state.state === "granted") {
          updateCameraVerify("ok", "Camera ready — tap Start Camera");
        } else {
          updateCameraVerify("unsupported", "Camera permission not yet granted");
        }
        return;
      }
      throw new Error("Permissions API unavailable");
    } catch (e) {
      // Permissions API not supported — try enumerateDevices as a soft check
      try {
        const devices = await navigator.mediaDevices.enumerateDevices();
        const hasVideo = devices.some(d => d.kind === "videoinput");
        if (hasVideo) {
          updateCameraVerify("unsupported", "Camera detected — tap Start Camera");
        } else {
          updateCameraVerify("unsupported", "No camera device found");
        }
      } catch (e2) {
        updateCameraVerify("unsupported", "Camera support could not be verified");
      }
    }
  }

  verifyCameraSupport();

  // ==========================================================
  // PWA INSTALL PROMPT
  // ==========================================================

  let deferredInstallPrompt = null;
  const pwaBanner = document.getElementById("erPwaInstallBanner");
  const pwaInstallBtn = document.getElementById("erPwaInstallBtn");

  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferredInstallPrompt = e;
    if (pwaBanner && pwaInstallBtn) {
      pwaBanner.classList.add("er-pwa-install--show");
    }
  });

  if (pwaInstallBtn) {
    pwaInstallBtn.addEventListener("click", async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const choice = await deferredInstallPrompt.userChoice;
      if (choice.outcome === "accepted") {
        if (pwaBanner) pwaBanner.style.display = "none";
      }
      deferredInstallPrompt = null;
    });
  }

  // Hide install banner if already running as standalone PWA
  if (window.matchMedia && window.matchMedia("(display-mode: standalone)").matches) {
    if (pwaBanner) pwaBanner.style.display = "none";
  }

  // ==========================================================
  // SHUTTER BUTTON — CAPTURE PHOTO
  // ==========================================================

  const shutterBtn = document.getElementById("shutterBtn");
  const shutterLabel = document.getElementById("shutterLabel");

  if (shutterBtn) {
    shutterBtn.addEventListener("click", () => {
      if (!mediaStream && !isDemoMode && studioMode !== "upload") {
        startCamera();
        return;
      }
      if (!canvas) return;

      const ring = shutterBtn.querySelector(".er-shutter-ring");
      if (ring) {
        ring.style.transform = "scale(0)";
        setTimeout(() => { ring.style.transform = ""; }, 300);
      }

      try {
        const osc = new (window.AudioContext || window.webkitAudioContext)();
        const o = osc.createOscillator();
        const g = osc.createGain();
        o.type = "sine";
        o.frequency.setValueAtTime(900, osc.currentTime);
        o.frequency.exponentialRampToValueAtTime(200, osc.currentTime + 0.08);
        g.gain.setValueAtTime(0.3, osc.currentTime);
        g.gain.exponentialRampToValueAtTime(0.01, osc.currentTime + 0.08);
        o.connect(g); g.connect(osc.destination);
        o.start(); o.stop(osc.currentTime + 0.09);
      } catch (e) {}

      captureSnapshot(canvas, currentFilter);

      if (shutterLabel) {
        const old = shutterLabel.textContent;
        shutterLabel.textContent = "Captured!";
        setTimeout(() => { shutterLabel.textContent = old; }, 1400);
      }
    });
  }

  // Note: #capturePhotoBtn is already wired via snapBtn above; avoid double-capture listener.

  // ==========================================================
  // AUDIO
  // ==========================================================

  if (audioBtn) {
    audioBtn.addEventListener("click", () => {
      toggleAudio();
    });
  }

  function toggleAudio() {
    if (!audioContext) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;

      if (!AudioCtx) {
        return;
      }

      audioContext = new AudioCtx();
    }

    if (audioContext.state === "suspended") {
      audioContext.resume();
    }

    if (isAudioPlaying) {
      soundNodes.forEach((node) => {
        try {
          node.stop ? node.stop() : node.disconnect();
        } catch (e) {}
      });

      soundNodes = [];

      isAudioPlaying = false;

      audioBtn.innerHTML =
        '<span aria-hidden="true">🔊</span> Play Ambient Audio';
    } else {
      const osc = audioContext.createOscillator();

      const gain = audioContext.createGain();

      osc.type = "sine";

      osc.frequency.setValueAtTime(130, audioContext.currentTime);

      gain.gain.setValueAtTime(0.08, audioContext.currentTime);

      osc.connect(gain);

      gain.connect(audioContext.destination);

      osc.start();

      soundNodes.push(osc, gain);

      isAudioPlaying = true;

      audioBtn.innerHTML = '<span aria-hidden="true">🔇</span> Mute Audio';
    }
  }

  // ==========================================================
  // DEMO MODE BACKGROUND
  // ==========================================================

  function drawDemoBackground(ctx, w, h) {
    const time = performance.now() * 0.001;

    // Deep space gradient base
    const grad = ctx.createLinearGradient(0, 0, 0, h);
    grad.addColorStop(0, "#030712");
    grad.addColorStop(0.4, "#0a0e1a");
    grad.addColorStop(0.7, "#0f172a");
    grad.addColorStop(1, "#1e1b4b");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    // Starfield
    ctx.fillStyle = "rgba(255, 255, 255, 0.7)";
    for (let i = 0; i < 60; i++) {
      const sx = (Math.sin(i * 127.1 + 0.5) * 0.5 + 0.5) * w;
      const sy = (Math.cos(i * 311.7 + 0.3) * 0.5 + 0.5) * h;
      const sz = 0.5 + Math.sin(time * 1.5 + i) * 0.4;
      ctx.globalAlpha = Math.max(0.1, sz);
      ctx.beginPath();
      ctx.arc(sx, sy, sz + 0.3, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalAlpha = 1;

    // WEBZONEBW watermark
    ctx.save();
    ctx.globalAlpha = 0.12;
    ctx.fillStyle = "#38bdf8";
    ctx.font = "bold " + Math.round(h * 0.12) + "px sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText("WEBZONEBW-ER", w / 2, h * 0.35);

    ctx.globalAlpha = 0.08;
    ctx.font = Math.round(h * 0.04) + "px monospace";
    ctx.fillStyle = "#a78bfa";
    ctx.fillText("DEMO MODE — SELECT A LENS EFFECT", w / 2, h * 0.5);
    ctx.restore();

    // Floating tech nodes
    for (let i = 0; i < techNodes.length; i++) {
      const node = techNodes[i];
      node.angle += node.speed;
      const nx = w * 0.5 + Math.cos(node.angle) * w * node.radius * 0.4;
      const ny = h * 0.5 + Math.sin(node.angle) * h * node.radius * 0.4;

      ctx.save();
      ctx.globalAlpha = 0.25;
      ctx.fillStyle = "#38bdf8";
      ctx.font = "11px monospace";
      ctx.textAlign = "center";
      ctx.fillText(node.label, nx, ny);
      ctx.restore();
    }

    // Matrix rain
    ctx.save();
    ctx.font = "12px monospace";
    ctx.textAlign = "center";
    for (let i = 0; i < matrixDrops.length; i++) {
      const d = matrixDrops[i];
      d.y += d.speed;
      if (d.y > 1.05) {
        d.y = -0.05;
      }
      const mx = d.x * w;
      const my = d.y * h;

      for (let c = 0; c < Math.min(d.length, 6); c++) {
        ctx.globalAlpha = Math.max(0, 0.55 - c * 0.09);
        ctx.fillStyle = c === 0 ? "#38bdf8" : "#a78bfa";
        ctx.fillText(
          matrixChars[(i + c + Math.floor(time * 3)) % matrixChars.length],
          mx,
          my - c * 14,
        );
      }
    }
    ctx.restore();
  }

  // ==========================================================
  // GHOST EFFECT IMPLEMENTATIONS
  // ==========================================================

  function drawGhostAura(ctx, w, h, time) {
    ctx.save();

    // Create translucent spectral aura around face
    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const radius = Math.max(w, h) * 0.4;

    // Ethereal ghost aura with multiple layers
    for (let i = 0; i < 4; i++) {
      const auraRadius = radius + Math.sin(time * 1.5 + i) * 15;
      const alpha = 0.08 - i * 0.015;

      const aura = ctx.createRadialGradient(cx, cy, 0, cx, cy, auraRadius);
      aura.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      aura.addColorStop(0.3, `rgba(200, 200, 255, ${alpha * 0.7})`);
      aura.addColorStop(0.6, `rgba(150, 150, 255, ${alpha * 0.4})`);
      aura.addColorStop(1, 'transparent');

      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, w, h);
    }

    // Floating spectral particles
    ctx.fillStyle = 'rgba(255, 255, 255, 0.7)';

    for (let i = 0; i < 20; i++) {
      const angle = (time * 0.8 + i * Math.PI * 2 / 20) % (Math.PI * 2);
      const distance = radius * 0.6 + Math.sin(time * 2 + i) * radius * 0.3;
      const x = cx + Math.cos(angle) * distance;
      const y = cy + Math.sin(angle) * distance;
      const size = 2 + Math.sin(time * 3 + i) * 1.5;

      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ghostly wisps
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.3)';
    ctx.lineWidth = 1;

    for (let i = 0; i < 8; i++) {
      const startX = cx + (Math.random() - 0.5) * radius;
      const startY = cy + (Math.random() - 0.5) * radius;
      const endX = startX + Math.sin(time + i) * 30;
      const endY = startY + Math.cos(time + i) * 30;

      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawSpiritPossession(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const radius = Math.max(w, h) * 0.35;

    // Dark possession aura
    const possessionGradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    possessionGradient.addColorStop(0, 'rgba(128, 0, 128, 0.4)');
    possessionGradient.addColorStop(0.5, 'rgba(75, 0, 130, 0.3)');
    possessionGradient.addColorStop(0.8, 'rgba(25, 25, 112, 0.2)');
    possessionGradient.addColorStop(1, 'transparent');

    ctx.fillStyle = possessionGradient;
    ctx.fillRect(0, 0, w, h);

    // Glowing possessed eyes effect
    const eyeY = cy - radius * 0.1;
    const eyeSpacing = radius * 0.3;

    // Left eye
    const leftEyeGlow = ctx.createRadialGradient(cx - eyeSpacing, eyeY, 0, cx - eyeSpacing, eyeY, radius * 0.15);
    leftEyeGlow.addColorStop(0, 'rgba(255, 0, 0, 0.9)');
    leftEyeGlow.addColorStop(0.5, 'rgba(255, 0, 0, 0.6)');
    leftEyeGlow.addColorStop(1, 'transparent');

    ctx.fillStyle = leftEyeGlow;
    ctx.beginPath();
    ctx.arc(cx - eyeSpacing, eyeY, radius * 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Right eye
    const rightEyeGlow = ctx.createRadialGradient(cx + eyeSpacing, eyeY, 0, cx + eyeSpacing, eyeY, radius * 0.15);
    rightEyeGlow.addColorStop(0, 'rgba(255, 0, 0, 0.9)');
    rightEyeGlow.addColorStop(0.5, 'rgba(255, 0, 0, 0.6)');
    rightEyeGlow.addColorStop(1, 'transparent');

    ctx.fillStyle = rightEyeGlow;
    ctx.beginPath();
    ctx.arc(cx + eyeSpacing, eyeY, radius * 0.15, 0, Math.PI * 2);
    ctx.fill();

    // Dark energy tendrils
    ctx.strokeStyle = 'rgba(128, 0, 128, 0.6)';
    ctx.lineWidth = 2;

    for (let i = 0; i < 6; i++) {
      const angle = (time * 0.5 + i * Math.PI * 2 / 6) % (Math.PI * 2);
      const startX = cx + Math.cos(angle) * radius * 0.3;
      const startY = cy + Math.sin(angle) * radius * 0.3;
      const endX = cx + Math.cos(angle) * radius * 0.8;
      const endY = cy + Math.sin(angle) * radius * 0.8;

      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
    }

    // Pulsing dark energy
    const pulseAlpha = 0.2 + Math.sin(time * 2) * 0.1;
    const pulseGradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.6);
    pulseGradient.addColorStop(0, `rgba(128, 0, 128, ${pulseAlpha})`);
    pulseGradient.addColorStop(1, 'transparent');

    ctx.fillStyle = pulseGradient;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }

  function drawPhantomVeil(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const radius = Math.max(w, h) * 0.4;

    // Mysterious phantom mist layers
    for (let layer = 0; layer < 3; layer++) {
      const mistOffset = time * 0.3 + layer * 2;
      const mistAlpha = 0.1 - layer * 0.02;

      ctx.fillStyle = `rgba(200, 200, 255, ${mistAlpha})`;

      // Create flowing mist effect
      for (let i = 0; i < 5; i++) {
        const mistX = cx + Math.sin(mistOffset + i * 1.2) * radius * 0.6;
        const mistY = cy + Math.cos(mistOffset + i * 0.8) * radius * 0.4;
        const mistSize = radius * 0.3 + Math.sin(mistOffset + i) * radius * 0.1;

        const mistGradient = ctx.createRadialGradient(mistX, mistY, 0, mistX, mistY, mistSize);
        mistGradient.addColorStop(0, `rgba(200, 200, 255, ${mistAlpha})`);
        mistGradient.addColorStop(0.5, `rgba(150, 150, 255, ${mistAlpha * 0.5})`);
        mistGradient.addColorStop(1, 'transparent');

        ctx.fillStyle = mistGradient;
        ctx.fillRect(0, 0, w, h);
      }
    }

    // Phantom sparks
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';

    for (let i = 0; i < 15; i++) {
      const sparkX = cx + (Math.sin(time * 2 + i) * 0.7 + Math.random() * 0.6 - 0.3) * radius;
      const sparkY = cy + (Math.cos(time * 1.5 + i) * 0.7 + Math.random() * 0.6 - 0.3) * radius;
      const sparkSize = 1 + Math.sin(time * 4 + i) * 1;

      ctx.beginPath();
      ctx.arc(sparkX, sparkY, sparkSize, 0, Math.PI * 2);
      ctx.fill();
    }

    // Ethereal veil edges
    ctx.strokeStyle = 'rgba(200, 200, 255, 0.4)';
    ctx.lineWidth = 1;
    ctx.setLineDash([5, 5]);
    ctx.lineDashOffset = time * 20;

    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.restore();
  }

  // ==========================================================
  // ZOMBIE EFFECT IMPLEMENTATIONS
  // ==========================================================

  function drawZombieVirus(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const radius = Math.max(w, h) * 0.4;

    // Sickly green virus infection aura
    const virusGradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    virusGradient.addColorStop(0, 'rgba(0, 255, 0, 0.25)');
    virusGradient.addColorStop(0.3, 'rgba(50, 205, 50, 0.2)');
    virusGradient.addColorStop(0.6, 'rgba(34, 139, 34, 0.15)');
    virusGradient.addColorStop(0.8, 'rgba(0, 100, 0, 0.1)');
    virusGradient.addColorStop(1, 'transparent');

    ctx.fillStyle = virusGradient;
    ctx.fillRect(0, 0, w, h);

    // Rotting skin patches
    ctx.fillStyle = 'rgba(139, 69, 19, 0.6)';

    for (let i = 0; i < 8; i++) {
      const patchX = cx + (Math.sin(time * 0.5 + i) * 0.6 + Math.random() * 0.4 - 0.2) * radius;
      const patchY = cy + (Math.cos(time * 0.3 + i) * 0.6 + Math.random() * 0.4 - 0.2) * radius;
      const patchSize = 15 + Math.sin(time + i) * 5;

      ctx.beginPath();
      ctx.arc(patchX, patchY, patchSize, 0, Math.PI * 2);
      ctx.fill();
    }

    // Virus particles
    ctx.fillStyle = 'rgba(0, 255, 0, 0.8)';

    for (let i = 0; i < 25; i++) {
      const angle = (time * 1.2 + i * Math.PI * 2 / 25) % (Math.PI * 2);
      const distance = radius * 0.5 + Math.sin(time * 2 + i) * radius * 0.3;
      const x = cx + Math.cos(angle) * distance;
      const y = cy + Math.sin(angle) * distance;
      const size = 2 + Math.sin(time * 3 + i) * 1;

      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Pulsing infection
    const pulseAlpha = 0.15 + Math.sin(time * 1.8) * 0.08;
    const pulseGradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.7);
    pulseGradient.addColorStop(0, `rgba(0, 255, 0, ${pulseAlpha})`);
    pulseGradient.addColorStop(1, 'transparent');

    ctx.fillStyle = pulseGradient;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }

  function drawUndeadPlague(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const radius = Math.max(w, h) * 0.4;

    // Dark plague atmosphere
    const plagueGradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    plagueGradient.addColorStop(0, 'rgba(139, 0, 0, 0.3)');
    plagueGradient.addColorStop(0.4, 'rgba(75, 0, 130, 0.25)');
    plagueGradient.addColorStop(0.7, 'rgba(25, 25, 112, 0.2)');
    plagueGradient.addColorStop(1, 'transparent');

    ctx.fillStyle = plagueGradient;
    ctx.fillRect(0, 0, w, h);

    // Decaying skin texture
    ctx.fillStyle = 'rgba(105, 105, 105, 0.7)';

    for (let i = 0; i < 12; i++) {
      const decayX = cx + (Math.sin(time * 0.4 + i) * 0.7 + Math.random() * 0.3 - 0.15) * radius;
      const decayY = cy + (Math.cos(time * 0.6 + i) * 0.7 + Math.random() * 0.3 - 0.15) * radius;
      const decaySize = 20 + Math.sin(time + i) * 8;

      ctx.beginPath();
      ctx.arc(decayX, decayY, decaySize, 0, Math.PI * 2);
      ctx.fill();
    }

    // Plague mist
    ctx.fillStyle = 'rgba(128, 128, 128, 0.4)';

    for (let i = 0; i < 10; i++) {
      const mistX = cx + Math.sin(time * 0.8 + i * 1.5) * radius * 0.8;
      const mistY = cy + Math.cos(time * 0.6 + i * 1.2) * radius * 0.6;
      const mistSize = 30 + Math.sin(time * 2 + i) * 15;

      const mistGradient = ctx.createRadialGradient(mistX, mistY, 0, mistX, mistY, mistSize);
      mistGradient.addColorStop(0, 'rgba(128, 128, 128, 0.4)');
      mistGradient.addColorStop(0.5, 'rgba(105, 105, 105, 0.2)');
      mistGradient.addColorStop(1, 'transparent');

      ctx.fillStyle = mistGradient;
      ctx.fillRect(0, 0, w, h);
    }

    // Dark energy swirls
    ctx.strokeStyle = 'rgba(75, 0, 130, 0.6)';
    ctx.lineWidth = 2;

    for (let i = 0; i < 5; i++) {
      const swirlAngle = time * 0.5 + i * Math.PI * 2 / 5;
      const swirlRadius = radius * 0.6 + Math.sin(time + i) * radius * 0.2;
      const swirlX = cx + Math.cos(swirlAngle) * swirlRadius;
      const swirlY = cy + Math.sin(swirlAngle) * swirlRadius;

      ctx.beginPath();
      ctx.arc(swirlX, swirlY, 15, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.restore();
  }

  function drawWalkingDead(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const radius = Math.max(w, h) * 0.4;

    // Apocalyptic survivor aura
    const survivorGradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    survivorGradient.addColorStop(0, 'rgba(139, 90, 43, 0.25)');
    survivorGradient.addColorStop(0.4, 'rgba(160, 82, 45, 0.2)');
    survivorGradient.addColorStop(0.7, 'rgba(101, 67, 33, 0.15)');
    survivorGradient.addColorStop(1, 'transparent');

    ctx.fillStyle = survivorGradient;
    ctx.fillRect(0, 0, w, h);

    // Worn survivor texture
    ctx.fillStyle = 'rgba(101, 67, 33, 0.6)';

    for (let i = 0; i < 10; i++) {
      const textureX = cx + (Math.sin(time * 0.3 + i) * 0.8 + Math.random() * 0.2 - 0.1) * radius;
      const textureY = cy + (Math.cos(time * 0.4 + i) * 0.8 + Math.random() * 0.2 - 0.1) * radius;
      const textureSize = 25 + Math.sin(time + i) * 10;

      ctx.beginPath();
      ctx.arc(textureX, textureY, textureSize, 0, Math.PI * 2);
      ctx.fill();
    }

    // Dust particles (apocalyptic atmosphere)
    ctx.fillStyle = 'rgba(139, 90, 43, 0.7)';

    for (let i = 0; i < 30; i++) {
      const dustX = cx + (Math.random() - 0.5) * radius * 1.5;
      const dustY = cy + (Math.random() - 0.5) * radius * 1.5;
      const dustSize = 1 + Math.random() * 3;

      ctx.beginPath();
      ctx.arc(dustX, dustY, dustSize, 0, Math.PI * 2);
      ctx.fill();
    }

    // Survival gear highlights
    ctx.fillStyle = 'rgba(255, 215, 0, 0.6)';

    for (let i = 0; i < 6; i++) {
      const gearAngle = (time * 0.2 + i * Math.PI * 2 / 6) % (Math.PI * 2);
      const gearX = cx + Math.cos(gearAngle) * radius * 0.7;
      const gearY = cy + Math.sin(gearAngle) * radius * 0.7;
      const gearSize = 4 + Math.sin(time * 2 + i) * 2;

      ctx.beginPath();
      ctx.arc(gearX, gearY, gearSize, 0, Math.PI * 2);
      ctx.fill();
    }

    // Post-apocalyptic haze
    const hazeAlpha = 0.1 + Math.sin(time * 0.5) * 0.05;
    const hazeGradient = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.8);
    hazeGradient.addColorStop(0, `rgba(139, 90, 43, ${hazeAlpha})`);
    hazeGradient.addColorStop(1, 'transparent');

    ctx.fillStyle = hazeGradient;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }

  // ==========================================================
  // MOTHER CARE EFFECTS
  // ==========================================================

  function drawMotherCare(ctx, w, h, time) {
    ctx.save();

    // Forehead/upper-face positioning for maternal care effect
    const cx = faceBox.x * w;
    const cy = faceBox.y * h - (faceBox.h * h * 0.2); // Shift upward for forehead focus
    const radius = Math.max(w, h) * 0.35;

    // Polish version - delicate maternal aura
    // Quiet → delicate → warm → protective → alive
    const polishGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius);
    polishGlow.addColorStop(0, 'rgba(255, 228, 196, 0.25)'); // Warm peach
    polishGlow.addColorStop(0.3, 'rgba(255, 218, 185, 0.18)'); // Soft peach
    polishGlow.addColorStop(0.6, 'rgba(255, 192, 203, 0.12)'); // Light pink
    polishGlow.addColorStop(0.8, 'rgba(221, 160, 221, 0.08)'); // Thistle
    polishGlow.addColorStop(1, 'rgba(176, 196, 222, 0.04)'); // Light steel blue

    ctx.fillStyle = polishGlow;
    ctx.fillRect(0, 0, w, h);

    // Delicate floating particles representing maternal warmth
    ctx.fillStyle = 'rgba(255, 228, 196, 0.6)';

    for (let i = 0; i < 12; i++) {
      const angle = (time * 0.3 + i * Math.PI * 2 / 12) % (Math.PI * 2);
      const distance = radius * 0.7 + Math.sin(time * 2 + i) * radius * 0.2;
      const x = cx + Math.cos(angle) * distance;
      const y = cy + Math.sin(angle) * distance;
      const size = 3 + Math.sin(time * 3 + i) * 1.5;

      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }

    // Subtle protective aura rings
    ctx.strokeStyle = 'rgba(255, 218, 185, 0.3)';
    ctx.lineWidth = 1;

    for (let i = 1; i <= 3; i++) {
      const ringRadius = radius * (0.5 + i * 0.3);
      const alpha = 0.3 - i * 0.08;
      ctx.globalAlpha = alpha;

      ctx.beginPath();
      ctx.arc(cx, cy, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;

    // Soft warm light rays emanating from forehead area
    ctx.strokeStyle = 'rgba(255, 228, 196, 0.2)';
    ctx.lineWidth = 2;

    for (let i = 0; i < 6; i++) {
      const angle = (i * Math.PI * 2 / 6) + time * 0.1;
      const startX = cx + Math.cos(angle) * radius * 0.3;
      const startY = cy + Math.sin(angle) * radius * 0.3;
      const endX = cx + Math.cos(angle) * radius * 0.8;
      const endY = cy + Math.sin(angle) * radius * 0.8;

      ctx.beginPath();
      ctx.moveTo(startX, startY);
      ctx.lineTo(endX, endY);
      ctx.stroke();
    }

    // Gentle pulsing effect to show "alive" quality
    const pulseAlpha = 0.1 + Math.sin(time * 1.5) * 0.05;
    const pulseGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, radius * 0.6);
    pulseGlow.addColorStop(0, `rgba(255, 228, 196, ${pulseAlpha})`);
    pulseGlow.addColorStop(1, 'transparent');

    ctx.fillStyle = pulseGlow;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }

  // ==========================================================
  // MAIN RENDER PIPELINE
  // ==========================================================

  function startRenderLoop() {
    if (animFrameId) {
      cancelAnimationFrame(animFrameId);
    }

    erPerf.running = true;
    erPerf.frame = 0;

    function render() {
      if (!erPerf.running) return;

      const w = canvas.width || 640;
      const h = canvas.height || 480;
      const time = performance.now() * 0.001;
      erPerf.frame += 1;

      // Face detection is intentionally decoupled from the
      // paint loop. This prevents async detector work from
      // competing with every camera frame.
      if (
        erPerf.frame % (isERMobile() ? 4 : 2) === 0 &&
        time * 1000 - erPerf.lastFaceUpdate > (isERMobile() ? 180 : 120)
      ) {
        erPerf.lastFaceUpdate = time * 1000;
        updateFaceTracking();
      }

      // Pose / motion energy for POSE EFFECTS — throttled,
      // decoupled from the paint loop like face detection.
      if (time * 1000 - lastMotionUpdate > 110) {
        lastMotionUpdate = time * 1000;
        updateMotionTracking();
      }

      // Base live feed
      if (studioMode === "upload" && uploadedImage) {
        ctx.drawImage(uploadedImage, 0, 0, w, h);
      } else if (isDemoMode) {
        drawDemoBackground(ctx, w, h);
      } else if (video.readyState >= 2) {
        ctx.drawImage(video, 0, 0, w, h);
      }

      // Auto-HD is deliberately throttled on phones/tablets.
      // The old version performed a full-frame getImageData()
      // on every RAF frame, which is the primary freeze risk.
      const enhancementWanted =
        isAutoHdEnabled &&
        !isERMobile() &&
        (currentFilter === "cartoon" ||
          currentFilter === "studiohd" ||
          currentFilter === "cinematic" ||
          activeMagazine !== "none");

      if (
        enhancementWanted &&
        erPerf.frame - erPerf.lastEnhance >= erPerf.enhancementInterval
      ) {
        erPerf.lastEnhance = erPerf.frame;
        applyAutoQualityEnhancement(ctx, w, h);
      }

      // AI-style background depth can run at the normal paint rate
      // because it uses the already-rendered frame rather than a
      // second camera stream.
      if (currentFilter === "ai-background") {
        drawAIBackgroundDepth(ctx, w, h);
      }

      /* SMART ENVIRONMENT STACK —
       * 1. Environment + Atmosphere UNDER the effect
       * 2. Effect shader
       * 3. Frame OVER the effect
       * Strength scales actual rendered intensity (0% = disabled). */
      const erFxTime = studioState.animationEnabled ? time : 0;

      applyStudioEnvironmentStack(ctx, w, h, time);

      if (studioState.effectEnabled) {
        if (studioState.strength > 0.02) {
          erApplyStrengthScaledEffect(w, h, erFxTime);
        }
      }

      applyStudioFrameStack(ctx, w, h, time);

      if (isStudioLightEnabled) {
        applyStudioVignette(ctx, w, h);
      }

      animFrameId = requestAnimationFrame(render);
    }

    render();
  }

  // ==========================================================
  // FACE TRACKING ENGINE — delegates to UnifiedFaceTracker
  // ==========================================================

  async function updateFaceTracking() {
    if (!isFaceTrackingEnabled) {
      return;
    }

    const now = performance.now();

    /* Single shared detection + smoothing pipeline.
     * Runs inside the RAF loop so tracking stays stable
     * during head movement and never resets on lens switch. */
    UnifiedFaceTracker.update(video, now);

    // Keep legacy globals in sync for any external consumers.
    isDetectingFace = UnifiedFaceTracker.isDetecting;
    isFaceDetected = UnifiedFaceTracker.faces.length > 0;
    detectionMethod = UnifiedFaceTracker.detectionMethod;
    faceDetectionConfidence = UnifiedFaceTracker.confidence;
    lastFaceDetectTimestamp = UnifiedFaceTracker.lastDetectTime;
  }

  // ==========================================================
  // AUTO-HD IMAGE ENHANCEMENT
  // ==========================================================

  function applyAutoQualityEnhancement(ctx, w, h) {
    try {
      const imgData = ctx.getImageData(0, 0, w, h);

      const d = imgData.data;

      /*
       * Moderate contrast enhancement.
       *
       * Kept deliberately lightweight for mobile
       * devices.
       */
      const contrast = 1.15;

      const intercept = 128 * (1 - contrast);

      for (let i = 0; i < d.length; i += 4) {
        d[i] = d[i] * contrast + intercept;

        d[i + 1] = d[i + 1] * contrast + intercept;

        d[i + 2] = d[i + 2] * contrast + intercept;

        /*
         * Vibrance enhancement.
         */
        const avg = (d[i] + d[i + 1] + d[i + 2]) / 3;

        const max = Math.max(d[i], d[i + 1], d[i + 2]);

        const amount = ((max - avg) / 255) * 1.3;

        if (amount > 0) {
          d[i] += (d[i] - avg) * amount;

          d[i + 1] += (d[i + 1] - avg) * amount;

          d[i + 2] += (d[i + 2] - avg) * amount;
        }
      }

      ctx.putImageData(imgData, 0, 0);
    } catch (e) {
      /*
       * Enhancement is optional.
       * Never allow it to stop the camera.
       */
    }
  }

  // ==========================================================
  // STUDIO VIGNETTE
  // ==========================================================

  function applyStudioVignette(ctx, w, h) {
    ctx.save();

    const rad = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.35,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.75,
    );

    rad.addColorStop(0, "transparent");

    rad.addColorStop(1, "rgba(0, 0, 0, 0.45)");

    ctx.fillStyle = rad;

    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }

  // ==========================================================
  // LIGHTWEIGHT AI-STYLE BACKGROUND DEPTH
  // ==========================================================
  function drawAIBackgroundDepth(ctx, w, h) {
    if (!isFaceDetected) return;

    // Lightweight on-device depth styling. It uses the detected face
    // box and a radial mask instead of running a heavyweight ML model
    // every frame, keeping mobile/tablet camera playback smooth.
    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const radius = Math.max(w, h) * 0.58;

    ctx.save();
    const grad = ctx.createRadialGradient(
      cx,
      cy,
      radius * 0.22,
      cx,
      cy,
      radius,
    );
    grad.addColorStop(0, "rgba(5,5,7,0)");
    grad.addColorStop(0.52, "rgba(5,5,7,.05)");
    grad.addColorStop(0.78, "rgba(5,5,7,.28)");
    grad.addColorStop(1, "rgba(5,5,7,.62)");
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, w, h);

    ctx.strokeStyle = "rgba(56,189,248,.28)";
    ctx.lineWidth = Math.max(1.5, w * 0.002);
    ctx.beginPath();
    ctx.ellipse(
      cx,
      cy,
      faceBox.w * w * 0.62,
      faceBox.h * h * 0.68,
      0,
      0,
      Math.PI * 2,
    );
    ctx.stroke();
    ctx.restore();
  }

  // ==========================================================
  // DOLLAR RAIN
  // ==========================================================
  function drawDollarRainEffect(ctx, w, h, time) {
    ctx.save();
    ctx.font = `700 ${Math.max(16, Math.min(34, w * 0.035))}px Arial`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const count = isERMobile() ? 18 : 30;
    for (let i = 0; i < count; i++) {
      const x = (((i * 83.17) % 100) / 100) * w;
      const speed = 0.05 + ((i * 17) % 9) * 0.008;
      const y = (((time * speed + i * 0.071) % 1.25) - 0.12) * h;
      const rot = Math.sin(time * 2 + i) * 0.35;
      ctx.save();
      ctx.translate(x, y);
      ctx.rotate(rot);
      ctx.globalAlpha = 0.45 + ((i * 13) % 5) * 0.1;
      ctx.fillStyle = "#7dffb2";
      ctx.shadowColor = "rgba(125,255,178,.8)";
      ctx.shadowBlur = 8;
      ctx.fillText("$", 0, 0);
      ctx.restore();
    }
    ctx.restore();
  }

  // ==========================================================
  // STYLIZED CELEBRITY-INSPIRED SPOTLIGHT
  // ==========================================================
  function drawCelebritySpotlight(ctx, w, h, time) {
    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const rx = Math.max(55, faceBox.w * w * 0.62);
    const ry = Math.max(75, faceBox.h * h * 0.62);

    ctx.save();
    ctx.globalAlpha = 0.22;
    const halo = ctx.createRadialGradient(
      cx,
      cy,
      0,
      cx,
      cy,
      Math.max(rx, ry) * 1.5,
    );
    halo.addColorStop(0, "rgba(56,189,248,.65)");
    halo.addColorStop(0.55, "rgba(168,85,247,.25)");
    halo.addColorStop(1, "transparent");
    ctx.fillStyle = halo;
    ctx.fillRect(0, 0, w, h);
    ctx.globalAlpha = 1;

    ctx.strokeStyle = "rgba(125,255,178,.9)";
    ctx.lineWidth = Math.max(2, w * 0.004);
    ctx.shadowColor = "rgba(125,255,178,.8)";
    ctx.shadowBlur = 12;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx, ry, Math.sin(time) * 0.015, 0, Math.PI * 2);
    ctx.stroke();

    ctx.font = `700 ${Math.max(11, Math.min(18, w * 0.02))}px Orbitron, Arial, sans-serif`;
    ctx.fillStyle = "rgba(255,255,255,.92)";
    ctx.textAlign = "center";
    ctx.fillText(
      "CELEBRITY SPOTLIGHT • WEBZONEBW",
      cx,
      Math.max(18, cy - ry - 14),
    );
    ctx.restore();
  }

  // ==========================================================
  // HERSHEY MOVIE LAUNCH — CHOCOLATE GLOW EXPERIENCE
  // ==========================================================

  function drawHersheyGlow(ctx, w, h, time, preset) {
    ctx.save();

    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const rx = (faceBox.w * w) / 2;
    const ry = (faceBox.h * h) / 2;

    /* Preset palettes — MILK soft warm chocolate, DARK deep cocoa
     * cinematic, CARAMEL golden caramel glow. */
    const palettes = {
      milk: {
        glow: "rgba(212, 160, 108, 0.30)",
        mid: "rgba(150, 98, 56, 0.18)",
        edge: "rgba(43, 24, 12, 0.20)",
        shimmer: "rgba(255, 224, 178, ",
        cheek: "rgba(214, 148, 92, 0.26)",
        vignette: "rgba(28, 15, 8, 0.26)",
      },
      dark: {
        glow: "rgba(122, 78, 46, 0.34)",
        mid: "rgba(72, 44, 26, 0.24)",
        edge: "rgba(18, 9, 4, 0.34)",
        shimmer: "rgba(240, 199, 150, ",
        cheek: "rgba(126, 78, 44, 0.30)",
        vignette: "rgba(10, 5, 2, 0.40)",
      },
      caramel: {
        glow: "rgba(250, 204, 120, 0.32)",
        mid: "rgba(222, 158, 78, 0.20)",
        edge: "rgba(60, 32, 12, 0.22)",
        shimmer: "rgba(255, 236, 190, ",
        cheek: "rgba(240, 176, 104, 0.28)",
        vignette: "rgba(40, 20, 6, 0.28)",
      },
    };
    const p = palettes[preset] || palettes.milk;

    /* Golden cinematic key light from upper-left, like a poster rig */
    const keyGrad = ctx.createRadialGradient(
      w * 0.28, h * 0.18, 20, w * 0.5, h * 0.5, Math.max(w, h) * 0.9,
    );
    keyGrad.addColorStop(0, p.glow);
    keyGrad.addColorStop(0.45, p.mid);
    keyGrad.addColorStop(1, p.edge);
    ctx.fillStyle = keyGrad;
    ctx.fillRect(0, 0, w, h);

    /* Face-aware glossy chocolate sheen — moving specular highlight */
    const sheenX = cx - rx * 0.3 + Math.sin(time * 0.8) * rx * 0.15;
    const sheenY = cy - ry * 0.35;
    const sheenR = Math.max(20, rx * 0.55);
    const sheen = ctx.createRadialGradient(sheenX, sheenY, 0, sheenX, sheenY, sheenR);
    sheen.addColorStop(0, p.shimmer + "0.30)");
    sheen.addColorStop(0.6, p.shimmer + "0.10)");
    sheen.addColorStop(1, "transparent");
    ctx.fillStyle = sheen;
    ctx.beginPath();
    ctx.ellipse(cx, cy, rx * 1.05, ry * 1.15, 0, 0, Math.PI * 2);
    ctx.fill();

    /* Cocoa shimmer particles — drifting gloss flecks */
    ctx.globalCompositeOperation = "lighter";
    for (let i = 1; i <= 10; i++) {
      const fx = erRand(i * 3.3 + 7) * w;
      const fy = ((erRand(i * 7.7 + 13) * h) + time * 12 * (0.4 + erRand(i) * 0.8)) % h;
      const rad = 1.5 + erRand(i * 5.1) * 3.5;
      ctx.fillStyle = p.shimmer + (0.22 + erRand(i * 2.9) * 0.2) + ")";
      ctx.beginPath();
      ctx.arc(fx, fy, rad, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.globalCompositeOperation = "source-over";

    /* Warm caramel blush on the cheeks */
    const cheekY = cy + ry * 0.14;
    const cheekR = Math.max(16, rx * 0.3);
    [cx - rx * 0.48, cx + rx * 0.48].forEach((bx) => {
      const blush = ctx.createRadialGradient(bx, cheekY, 0, bx, cheekY, cheekR);
      blush.addColorStop(0, p.cheek);
      blush.addColorStop(1, "transparent");
      ctx.fillStyle = blush;
      ctx.beginPath();
      ctx.arc(bx, cheekY, cheekR, 0, Math.PI * 2);
      ctx.fill();
    });

    /* Cinematic poster vignette */
    const vignette = ctx.createRadialGradient(
      cx, cy, Math.max(rx, ry) * 0.7, cx, cy, Math.max(w, h) * 0.72,
    );
    vignette.addColorStop(0, "transparent");
    vignette.addColorStop(1, p.vignette);
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }

  // ==========================================================
  // MASTER FILTER SHADER ROUTER
  // ==========================================================

  function applyArtThemeShader(ctx, w, h, filter, time) {
    switch (filter) {
      // ==================================================
      // REALISTIC AR
      // ==================================================

      case "goldenhour":
        drawGoldenHourGlam(ctx, w, h, time);

        break;

      case "hershey":
      case "hershey-milk":
        drawHersheyGlow(ctx, w, h, time, "milk");
        break;

      case "hershey-dark":
        drawHersheyGlow(ctx, w, h, time, "dark");
        break;

      case "hershey-caramel":
        drawHersheyGlow(ctx, w, h, time, "caramel");
        break;

      case "sunglasses":
        drawDesignerAviators(ctx, w, h, time);

        break;

      case "halo":
        drawNeonAngelHalo(ctx, w, h, time);

        break;

      case "vintage90s":
        drawVintage90sFilm(ctx, w, h, time);

        break;

      case "volcanic-lava":
        drawVolcanicLava(ctx, w, h, time);

        break;

      case "kawaii":
        drawKawaiiAnimeBlush(ctx, w, h, time);

        break;

      case "cyberwarrior":
        drawCyberWarriorFacePaint(ctx, w, h, time);

        break;

      case "noir":
        drawLeicaNoirCinema(ctx, w, h, time);

        break;

      case "icefrost":
        drawDiamondIceFrost(ctx, w, h, time);

        break;

      case "mother_care":
        drawMotherCare(ctx, w, h, time);

        break;

      // (webzonebw removed — drawWebZoneBWTheme not implemented)

      // ==================================================
      // ART / PORTRAIT
      // ==================================================

      case "cartoon":
        drawCartoonCelShader(ctx, w, h, time);

        break;

      case "studiohd":
        drawStudioPortraitHD(ctx, w, h, time);

        break;

      case "popart":
        drawPopArtMatrix(ctx, w, h, time);

        break;

      case "cyberpunk":
        drawCyberpunkNeon(ctx, w, h, time);

        break;

      case "cinematic":
        drawCinematic35mm(ctx, w, h, time);

        break;

      // ==================================================
      // TECHNOLOGY
      // ==================================================

      // (cyberhud, matrix, devops, cybersec, hologram removed — functions not implemented)

      case "glitch":
        drawDigitalGlitch(ctx, w, h, time);

        break;

      case "space":
        drawSpaceExplorer(ctx, w, h, time);

        break;

      // ==================================================
      // POSE EFFECTS — live camera body/pose reactive
      // ==================================================

      case "ghost-pose":
        drawGhostPoseAura(ctx, w, h, time);

        break;

      case "ghost-aura":
        drawGhostAura(ctx, w, h, time);

        break;

      case "spirit-possess":
        drawSpiritPossession(ctx, w, h, time);

        break;

      case "phantom-veil":
        drawPhantomVeil(ctx, w, h, time);

        break;

      case "pose-frame":
        drawPoseFrameAlign(ctx, w, h, time);

        break;

      case "pumpkin-pose":
        drawPumpkinPose(ctx, w, h, time);

        break;

      case "witch-ritual":
        drawWitchRitualPose(ctx, w, h, time);

        break;

      // ==================================================
      // ZOMBIE EFFECTS — Undead transformations
      // ==================================================

      case "zombie-virus":
        drawZombieVirus(ctx, w, h, time);

        break;

      case "undead-plague":
        drawUndeadPlague(ctx, w, h, time);

        break;

      case "walking-dead":
        drawWalkingDead(ctx, w, h, time);

        break;

      // ==================================================
      // VR EFFECTS — immersive environments on live camera
      // ==================================================

      case "vr-nebula":
        drawVRNebula(ctx, w, h, time);

        break;

      case "haunted-forest":
        drawHauntedForestVR(ctx, w, h, time);

        break;

      case "vr-cyberdeck":
        drawVRCyberdeck(ctx, w, h, time);

        break;

      case "vr-mansion":
        drawVRHauntedMansion(ctx, w, h, time);

        break;

      // (superhero, pumpkin, ghost, zombie, vampire, skeleton, spider, bats removed — functions not implemented)

      case "dollar-rain":
        drawDollarRainEffect(ctx, w, h, time);

        break;

      case "celebrity-spotlight":
        drawCelebritySpotlight(ctx, w, h, time);

        break;

      default:
        break;
    }
  }

  // ==========================================================
  // GOLDEN HOUR GLAM
  // ==========================================================

  function drawVolcanicLava(ctx, w, h, time) {
    const t = time * 0.001;
    const pulse = 0.5 + Math.sin(t * 1.8) * 0.12;

    ctx.save();
    ctx.globalCompositeOperation = "screen";

    const lava = ctx.createLinearGradient(0, h, w, 0);
    lava.addColorStop(0, "rgba(80, 8, 2, 0.42)");
    lava.addColorStop(0.42, "rgba(255, 75, 12, 0.18)");
    lava.addColorStop(1, "rgba(255, 180, 48, 0.08)");
    ctx.fillStyle = lava;
    ctx.fillRect(0, 0, w, h);

    ctx.globalCompositeOperation = "lighter";
    ctx.strokeStyle = "rgba(255, 112, 24, 0.28)";
    ctx.lineWidth = Math.max(1, w * 0.002);
    ctx.beginPath();
    ctx.moveTo(0, h * 0.78);
    for (let x = 0; x <= w; x += Math.max(18, w / 28)) {
      const y = h * 0.78 + Math.sin(x * 0.018 + t * 1.4) * h * 0.035;
      ctx.lineTo(x, y);
    }
    ctx.stroke();

    ctx.fillStyle = `rgba(255, 187, 66, ${0.38 + pulse * 0.2})`;
    const emberCount = Math.min(28, Math.max(12, Math.round(w / 40)));
    for (let i = 0; i < emberCount; i += 1) {
      const seed = i * 17.37;
      const x = ((seed * 13 + t * (8 + (i % 4) * 3)) % (w + 24)) - 12;
      const y = h - ((seed * 7 + t * (18 + (i % 5) * 4)) % (h * 0.82));
      const radius = 0.8 + (i % 3) * 0.55;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.globalCompositeOperation = "source-over";
    const edge = ctx.createRadialGradient(w / 2, h / 0.9, 0, w / 2, h / 2, Math.max(w, h) * 0.75);
    edge.addColorStop(0, "rgba(255, 86, 20, 0)");
    edge.addColorStop(0.72, "rgba(130, 12, 2, 0.04)");
    edge.addColorStop(1, "rgba(24, 3, 1, 0.32)");
    ctx.fillStyle = edge;
    ctx.fillRect(0, 0, w, h);
    ctx.restore();
  }

  function drawGoldenHourGlam(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;

    const cy = faceBox.y * h;

    const rx = (faceBox.w * w) / 2;

    const ry = (faceBox.h * h) / 2;

    // Warm cinematic lighting
    const sunGrad = ctx.createRadialGradient(0, 0, 50, w * 0.5, h * 0.5, w);

    sunGrad.addColorStop(0, "rgba(251, 191, 36, 0.28)");

    sunGrad.addColorStop(0.4, "rgba(249, 115, 22, 0.16)");

    sunGrad.addColorStop(0.8, "rgba(217, 70, 239, 0.08)");

    sunGrad.addColorStop(1, "rgba(15, 23, 42, 0.15)");

    ctx.fillStyle = sunGrad;

    ctx.fillRect(0, 0, w, h);

    // Flare particles
    for (let i = 1; i <= 4; i++) {
      const fx = i * 0.2 * w;

      const fy = i * 0.2 * h;

      const rad = 14 * i;

      const flareGrad = ctx.createRadialGradient(fx, fy, 0, fx, fy, rad);

      flareGrad.addColorStop(0, `rgba(253, 224, 71, ${0.35 / i})`);

      flareGrad.addColorStop(0.7, `rgba(249, 115, 22, ${0.15 / i})`);

      flareGrad.addColorStop(1, "transparent");

      ctx.fillStyle = flareGrad;

      ctx.beginPath();

      ctx.arc(fx, fy, rad, 0, Math.PI * 2);

      ctx.fill();
    }

    // Face-aware blush
    const leftCheekX = cx - rx * 0.45;

    const rightCheekX = cx + rx * 0.45;

    const cheekY = cy + ry * 0.12;

    const blushR = Math.max(16, rx * 0.28);

    [leftCheekX, rightCheekX].forEach((bx) => {
      const blush = ctx.createRadialGradient(bx, cheekY, 0, bx, cheekY, blushR);

      blush.addColorStop(0, "rgba(244, 114, 182, 0.28)");

      blush.addColorStop(0.6, "rgba(251, 113, 133, 0.12)");

      blush.addColorStop(1, "transparent");

      ctx.fillStyle = blush;

      ctx.beginPath();

      ctx.arc(bx, cheekY, blushR, 0, Math.PI * 2);

      ctx.fill();
    });

    // Eye catchlights
    ctx.fillStyle = "rgba(255,255,255,0.9)";

    ctx.shadowColor = "#fde047";

    ctx.shadowBlur = 8;

    ctx.beginPath();

    ctx.arc(cx - rx * 0.35, cy - ry * 0.16, 3.5, 0, Math.PI * 2);

    ctx.arc(cx + rx * 0.35, cy - ry * 0.16, 3.5, 0, Math.PI * 2);

    ctx.fill();

    ctx.restore();
  }

  // ==========================================================
  // DESIGNER AVIATORS
  // ==========================================================

  function drawDesignerAviators(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;

    const cy = faceBox.y * h - faceBox.h * h * 0.14;

    const rx = (faceBox.w * w) / 2;

    const lensW = rx * 0.44;

    const lensH = rx * 0.38;

    const bridgeGap = rx * 0.16;

    ctx.shadowColor = "rgba(0,0,0,0.6)";

    ctx.shadowBlur = 12;

    ctx.shadowOffsetY = 6;

    const leftX = cx - bridgeGap - lensW / 2;

    const rightX = cx + bridgeGap + lensW / 2;

    function drawAviatorLens(x, y, isRight) {
      ctx.save();

      ctx.beginPath();

      ctx.ellipse(
        x,
        y,
        lensW / 2,
        lensH / 2,
        isRight ? 0.08 : -0.08,
        0,
        Math.PI * 2,
      );

      const lensGrad = ctx.createLinearGradient(
        x,
        y - lensH / 2,
        x,
        y + lensH / 2,
      );

      lensGrad.addColorStop(0, "rgba(244, 63, 94, 0.88)");

      lensGrad.addColorStop(0.5, "rgba(251, 146, 60, 0.85)");

      lensGrad.addColorStop(1, "rgba(56, 189, 248, 0.88)");

      ctx.fillStyle = lensGrad;

      ctx.fill();

      ctx.lineWidth = 3.5;

      ctx.strokeStyle = "#eab308";

      ctx.shadowColor = "#facc15";

      ctx.shadowBlur = 4;

      ctx.stroke();

      // Animated glass glint
      const glint = ctx.createLinearGradient(
        x - lensW / 2,
        y - lensH / 2,
        x + lensW / 2,
        y + lensH / 2,
      );

      const sheenPos = Math.sin(time * 1.5) * 0.3 + 0.5;

      glint.addColorStop(Math.max(0, sheenPos - 0.2), "transparent");

      glint.addColorStop(sheenPos, "rgba(255,255,255,0.45)");

      glint.addColorStop(Math.min(1, sheenPos + 0.2), "transparent");

      ctx.fillStyle = glint;

      ctx.fill();

      ctx.restore();
    }

    drawAviatorLens(leftX, cy, false);

    drawAviatorLens(rightX, cy, true);

    // Bridge
    ctx.strokeStyle = "#eab308";

    ctx.lineWidth = 3;

    ctx.beginPath();

    ctx.moveTo(leftX + lensW * 0.2, cy - lensH * 0.4);

    ctx.lineTo(rightX - lensW * 0.2, cy - lensH * 0.4);

    ctx.moveTo(leftX + lensW * 0.42, cy);

    ctx.lineTo(rightX - lensW * 0.42, cy);

    ctx.stroke();

    ctx.restore();
  }

  // ==========================================================
  // NEON ANGEL HALO
  // ==========================================================

  function drawNeonAngelHalo(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;

    const cy = faceBox.y * h - faceBox.h * h * 0.6 + Math.sin(time * 3) * 8;

    const haloRx = faceBox.w * w * 0.45;

    const haloRy = haloRx * 0.32;

    ctx.shadowColor = "#fde047";

    ctx.shadowBlur = 28;

    ctx.strokeStyle = "#fef08a";

    ctx.lineWidth = 6;

    ctx.beginPath();

    ctx.ellipse(cx, cy, haloRx, haloRy, -0.05, 0, Math.PI * 2);

    ctx.stroke();

    ctx.shadowBlur = 10;

    ctx.strokeStyle = "#ffffff";

    ctx.lineWidth = 3;

    ctx.stroke();

    // Floating particles
    for (let i = 0; i < 7; i++) {
      const angle = (time * 1.5 + (i * Math.PI * 2) / 7) % (Math.PI * 2);

      const sx = cx + Math.cos(angle) * (haloRx + 12);

      const sy =
        cy + Math.sin(angle) * (haloRy + 6) - Math.sin(time * 2 + i) * 14;

      const sparkSize = 2 + Math.sin(time * 4 + i) * 1.5;

      ctx.fillStyle = "#ffffff";

      ctx.shadowColor = "#fde047";

      ctx.shadowBlur = 12;

      ctx.beginPath();

      ctx.arc(sx, sy, Math.max(1, sparkSize), 0, Math.PI * 2);

      ctx.fill();
    }

    ctx.restore();
  }

  // ==========================================================
  // VINTAGE 90S FILM
  // ==========================================================

  function drawVintage90sFilm(ctx, w, h, time) {
    ctx.save();

    const filmGrad = ctx.createLinearGradient(0, 0, w, h);

    filmGrad.addColorStop(0, "rgba(245,158,11,0.12)");

    filmGrad.addColorStop(0.5, "rgba(234,88,12,0.08)");

    filmGrad.addColorStop(1, "rgba(120,53,15,0.14)");

    ctx.fillStyle = filmGrad;

    ctx.fillRect(0, 0, w, h);

    // Film grain
    ctx.fillStyle = "rgba(0,0,0,0.08)";

    const step = 8;

    for (let x = 0; x < w; x += step * 3) {
      for (let y = 0; y < h; y += step * 3) {
        if (Math.random() > 0.6) {
          ctx.fillRect(x + Math.random() * 4, y + Math.random() * 4, 2, 2);
        }
      }
    }

    ctx.font = "bold 20px 'Courier New', monospace";

    ctx.fillStyle = "#ff6b00";

    ctx.shadowColor = "rgba(255,107,0,0.8)";

    ctx.shadowBlur = 10;

    ctx.textAlign = "right";

    ctx.fillText("'98 10 31 PM 08:42", w - 24, h - 24);

    ctx.restore();
  }

  // ==========================================================
  // KAWAII ANIME
  // ==========================================================

  function drawKawaiiAnimeBlush(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;

    const cy = faceBox.y * h;

    const rx = (faceBox.w * w) / 2;

    const ry = (faceBox.h * h) / 2;

    const cheekY = cy + ry * 0.14;

    const blushR = Math.max(18, rx * 0.28);

    [cx - rx * 0.46, cx + rx * 0.46].forEach((bx) => {
      const bgrad = ctx.createRadialGradient(bx, cheekY, 0, bx, cheekY, blushR);

      bgrad.addColorStop(0, "rgba(244,114,182,0.45)");

      bgrad.addColorStop(0.7, "rgba(251,113,133,0.2)");

      bgrad.addColorStop(1, "transparent");

      ctx.fillStyle = bgrad;

      ctx.beginPath();

      ctx.arc(bx, cheekY, blushR, 0, Math.PI * 2);

      ctx.fill();

      ctx.strokeStyle = "rgba(244,63,94,0.7)";

      ctx.lineWidth = 2.5;

      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();

        ctx.moveTo(bx + i * 7 - 4, cheekY - 5);

        ctx.lineTo(bx + i * 7 + 4, cheekY + 5);

        ctx.stroke();
      }
    });

    // Nose blush
    const noseGrad = ctx.createRadialGradient(
      cx,
      cy + ry * 0.05,
      0,
      cx,
      cy + ry * 0.05,
      rx * 0.14,
    );

    noseGrad.addColorStop(0, "rgba(251,113,133,0.4)");

    noseGrad.addColorStop(1, "transparent");

    ctx.fillStyle = noseGrad;

    ctx.beginPath();

    ctx.arc(cx, cy + ry * 0.05, rx * 0.14, 0, Math.PI * 2);

    ctx.fill();

    // Floating sparkles
    ctx.fillStyle = "#ffffff";

    ctx.shadowColor = "#f472b6";

    ctx.shadowBlur = 12;

    for (let i = 0; i < 5; i++) {
      const angle = time * 2 + (i * Math.PI * 2) / 5;

      const sx = cx + Math.cos(angle) * (rx * 0.9);

      const sy = cy + Math.sin(angle) * (ry * 0.8) - 10;

      ctx.font = "20px sans-serif";

      ctx.fillText(i % 2 === 0 ? "✨" : "💖", sx - 10, sy);
    }

    ctx.restore();
  }

  // ==========================================================
  // CYBER WARRIOR
  // ==========================================================

  function drawCyberWarriorFacePaint(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;

    const cy = faceBox.y * h;

    const rx = (faceBox.w * w) / 2;

    const ry = (faceBox.h * h) / 2;

    ctx.shadowColor = "#38bdf8";

    ctx.shadowBlur = 14;

    ctx.strokeStyle = "#38bdf8";

    ctx.lineWidth = 3;

    // Left cheek
    ctx.beginPath();

    ctx.moveTo(cx - rx * 0.3, cy + ry * 0.05);

    ctx.lineTo(cx - rx * 0.75, cy + ry * 0.18);

    ctx.lineTo(cx - rx * 0.9, cy + ry * 0.4);

    ctx.stroke();

    // Right cheek
    ctx.beginPath();

    ctx.moveTo(cx + rx * 0.3, cy + ry * 0.05);

    ctx.lineTo(cx + rx * 0.75, cy + ry * 0.18);

    ctx.lineTo(cx + rx * 0.9, cy + ry * 0.4);

    ctx.stroke();

    // Forehead sigil
    ctx.shadowColor = "#ec4899";

    ctx.strokeStyle = "#ec4899";

    ctx.beginPath();

    ctx.moveTo(cx, cy - ry * 0.65);

    ctx.lineTo(cx - 16, cy - ry * 0.45);

    ctx.lineTo(cx, cy - ry * 0.3);

    ctx.lineTo(cx + 16, cy - ry * 0.45);

    ctx.closePath();

    ctx.stroke();

    ctx.restore();
  }

  // ==========================================================
  // LEICA NOIR
  // ==========================================================

  function drawLeicaNoirCinema(ctx, w, h, time) {
    ctx.save();

    try {
      const imgData = ctx.getImageData(0, 0, w, h);

      const d = imgData.data;

      for (let i = 0; i < d.length; i += 4) {
        let lum = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;

        lum =
          lum < 128
            ? (lum * lum) / 128
            : 255 - ((255 - lum) * (255 - lum)) / 128;

        d[i] = lum;

        d[i + 1] = lum;

        d[i + 2] = lum;
      }

      ctx.putImageData(imgData, 0, 0);
    } catch (e) {}

    const noirVignette = ctx.createRadialGradient(
      w / 2,
      h / 2,
      Math.min(w, h) * 0.3,
      w / 2,
      h / 2,
      Math.max(w, h) * 0.72,
    );

    noirVignette.addColorStop(0, "transparent");

    noirVignette.addColorStop(1, "rgba(0,0,0,0.75)");

    ctx.fillStyle = noirVignette;

    ctx.fillRect(0, 0, w, h);

    ctx.font = "bold 13px -apple-system, BlinkMacSystemFont, sans-serif";

    ctx.fillStyle = "#ffffff";

    ctx.textAlign = "center";

    ctx.fillText("LEICA NOIR 35MM • F/1.4", w / 2, h - 16);

    ctx.restore();
  }

  // ==========================================================
  // DIAMOND ICE FROST
  // ==========================================================

  function drawDiamondIceFrost(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;

    const cy = faceBox.y * h;

    const rx = (faceBox.w * w) / 2;

    const ry = (faceBox.h * h) / 2;

    const frostGrad = ctx.createRadialGradient(
      cx,
      cy,
      rx * 0.5,
      w / 2,
      h / 2,
      Math.max(w, h),
    );

    frostGrad.addColorStop(0, "transparent");

    frostGrad.addColorStop(0.7, "rgba(186,230,253,0.1)");

    frostGrad.addColorStop(1, "rgba(56,189,248,0.25)");

    ctx.fillStyle = frostGrad;

    ctx.fillRect(0, 0, w, h);

    const sparklePoints = [
      {
        x: cx - rx * 0.48,

        y: cy + ry * 0.1,
      },

      {
        x: cx + rx * 0.48,

        y: cy + ry * 0.1,
      },

      {
        x: cx - rx * 0.35,

        y: cy - ry * 0.18,
      },

      {
        x: cx + rx * 0.35,

        y: cy - ry * 0.18,
      },

      {
        x: cx,

        y: cy - ry * 0.4,
      },
    ];

    sparklePoints.forEach((pt, idx) => {
      const rot = time * 2 + idx;

      const size = 12 + Math.sin(time * 4 + idx) * 5;

      ctx.save();

      ctx.translate(pt.x, pt.y);

      ctx.rotate(rot);

      ctx.shadowColor = "#38bdf8";

      ctx.shadowBlur = 16;

      ctx.strokeStyle = "#ffffff";

      ctx.lineWidth = 2.5;

      ctx.beginPath();

      ctx.moveTo(-size, 0);

      ctx.lineTo(size, 0);

      ctx.moveTo(0, -size);

      ctx.lineTo(0, size);

      ctx.stroke();

      ctx.fillStyle = "#bae6fd";

      ctx.beginPath();

      ctx.arc(0, 0, 3, 0, Math.PI * 2);

      ctx.fill();

      ctx.restore();
    });

    ctx.restore();
  }

  // ==========================================================
  // CARTOON / ANIME CEL SHADER
  // ==========================================================

  let cartoonBuffer = null;
  let cartoonBufferContext = null;
  let cartoonPixelAccessUnavailable = false;

  function drawCartoonCelShader(ctx, w, h, time) {
    ctx.save();

    const scale = Math.min(1, 320 / Math.max(w, h));
    const bufferWidth = Math.max(1, Math.round(w * scale));
    const bufferHeight = Math.max(1, Math.round(h * scale));

    if (!cartoonBuffer) {
      cartoonBuffer = document.createElement("canvas");
      cartoonBufferContext = cartoonBuffer.getContext("2d", {
        willReadFrequently: true,
      });
    }

    if (!cartoonBufferContext) {
      ctx.restore();
      console.warn("[WEBZONE ER] Cartoon lens is unavailable: canvas processing could not start.");
      return;
    }

    if (cartoonBuffer.width !== bufferWidth || cartoonBuffer.height !== bufferHeight) {
      cartoonBuffer.width = bufferWidth;
      cartoonBuffer.height = bufferHeight;
    }

    cartoonBufferContext.drawImage(ctx.canvas, 0, 0, bufferWidth, bufferHeight);

    if (!cartoonPixelAccessUnavailable) {
      try {
        const imgData = cartoonBufferContext.getImageData(
          0,
          0,
          bufferWidth,
          bufferHeight,
        );
        const data = imgData.data;
        const step = 48;

        for (let i = 0; i < data.length; i += 4) {
          data[i] = Math.min(255, Math.floor(data[i] / step) * step + step / 2);
          data[i + 1] = Math.min(255, Math.floor(data[i + 1] / step) * step + step / 2);
          data[i + 2] = Math.min(255, Math.floor(data[i + 2] / step) * step + step / 2);
        }

        cartoonBufferContext.putImageData(imgData, 0, 0);
      } catch (error) {
        cartoonPixelAccessUnavailable = true;
        console.warn("[WEBZONE ER] Cartoon color quantization unavailable; using pixelated preview.", error);
      }
    }

    ctx.drawImage(cartoonBuffer, 0, 0, w, h);

    // Comic frame
    ctx.strokeStyle = "#000000";

    ctx.lineWidth = 6;

    ctx.strokeRect(3, 3, w - 6, h - 6);

    // Action lines
    ctx.strokeStyle = "rgba(0,0,0,0.4)";

    ctx.lineWidth = 2;

    for (let i = 0; i < 6; i++) {
      ctx.beginPath();

      ctx.moveTo(w - i * 20, 0);

      ctx.lineTo(w, i * 20);

      ctx.stroke();
    }

    // Face sparkle
    const cx = faceBox.x * w;

    const cy = faceBox.y * h;

    ctx.fillStyle = "#fde047";

    ctx.font = "24px sans-serif";

    ctx.fillText("✨", cx + h * 0.12, cy - h * 0.1);

    ctx.restore();
  }

  // ==========================================================
  // STUDIO PORTRAIT HD
  // ==========================================================

  function drawStudioPortraitHD(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;

    const cy = faceBox.y * h;

    const grad = ctx.createLinearGradient(0, 0, w, h);

    grad.addColorStop(0, "rgba(251,146,60,0.12)");

    grad.addColorStop(0.5, "transparent");

    grad.addColorStop(1, "rgba(147,51,234,0.1)");

    ctx.fillStyle = grad;

    ctx.fillRect(0, 0, w, h);

    // Subtle eye catchlights
    ctx.fillStyle = "rgba(255,255,255,0.85)";

    ctx.beginPath();

    ctx.arc(cx - h * 0.055, cy - h * 0.02, 3, 0, Math.PI * 2);

    ctx.arc(cx + h * 0.055, cy - h * 0.02, 3, 0, Math.PI * 2);

    ctx.fill();

    ctx.restore();
  }

  // ==========================================================
  // POP ART MATRIX
  // ==========================================================

  function drawPopArtMatrix(ctx, w, h, time) {
    ctx.save();

    ctx.fillStyle = "rgba(236,72,153,0.15)";

    ctx.fillRect(0, 0, w, h);

    // Halftone dots
    ctx.fillStyle = "rgba(0,0,0,0.12)";

    for (let x = 10; x < w; x += 18) {
      for (let y = 10; y < h; y += 18) {
        ctx.beginPath();

        ctx.arc(x, y, 2.5, 0, Math.PI * 2);

        ctx.fill();
      }
    }

    // Speech bubble
    const cx = faceBox.x * w;

    const cy = faceBox.y * h;

    const bx = cx + h * 0.08;

    const by = cy - h * 0.18;

    ctx.fillStyle = "#ffffff";

    ctx.strokeStyle = "#000000";

    ctx.lineWidth = 3;

    ctx.beginPath();

    ctx.roundRect(bx, by, 110, 36, 12);

    ctx.fill();

    ctx.stroke();

    ctx.fillStyle = "#000000";

    ctx.font = "bold 13px sans-serif";

    ctx.textAlign = "center";

    ctx.fillText("POW! ✨", bx + 55, by + 22);

    ctx.restore();
  }

  // ==========================================================
  // CYBERPUNK NEON
  // ==========================================================

  function drawCyberpunkNeon(ctx, w, h, time) {
    ctx.save();

    const grad = ctx.createLinearGradient(0, 0, w, 0);

    grad.addColorStop(0, "rgba(6,182,212,0.22)");

    grad.addColorStop(1, "rgba(236,72,153,0.22)");

    ctx.fillStyle = grad;

    ctx.fillRect(0, 0, w, h);

    // Animated scan line
    ctx.strokeStyle = "rgba(34,211,238,0.6)";

    ctx.lineWidth = 1;

    const gy = (time * 120) % h;

    ctx.beginPath();

    ctx.moveTo(0, gy);

    ctx.lineTo(w, gy);

    ctx.stroke();

    ctx.restore();
  }

  // ==========================================================
  // CINEMATIC 35MM
  // ==========================================================

  function drawCinematic35mm(ctx, w, h, time) {
    ctx.save();

    const barH = h * 0.11;

    // Letterbox
    ctx.fillStyle = "#000000";

    ctx.fillRect(0, 0, w, barH);

    ctx.fillRect(0, h - barH, w, barH);

    // Teal/orange grade
    const grad = ctx.createLinearGradient(0, 0, 0, h);

    grad.addColorStop(0, "rgba(15,118,110,0.15)");

    grad.addColorStop(0.5, "rgba(249,115,22,0.12)");

    grad.addColorStop(1, "rgba(15,23,42,0.2)");

    ctx.fillStyle = grad;

    ctx.fillRect(0, barH, w, h - barH * 2);

    ctx.fillStyle = "#ffffff";

    ctx.font = "10px monospace";

    ctx.textAlign = "left";

    ctx.fillText("REC ● 4K 24FPS | 35MM ANAMORPHIC", 20, barH - 8);

    ctx.restore();
  }

  // ==========================================================
  // DIGITAL GLITCH
  // ==========================================================

  function drawDigitalGlitch(ctx, w, h, time) {
    ctx.save();

    const sliceCount = 8;

    for (let i = 0; i < sliceCount; i++) {
      if (Math.sin(time * 12 + i * 4) > 0.4) {
        const sy = Math.floor(
          (Math.sin(time * 8 + i * 2) * 0.5 + 0.5) * (h - 40),
        );

        const sHeight = Math.floor(Math.random() * 20 + 8);

        const shiftX =
          (Math.sin(time * 25 + i * 7) > 0 ? 1 : -1) *
          Math.floor(Math.random() * 22 + 6);

        try {
          const slice = ctx.getImageData(0, sy, w, sHeight);

          ctx.putImageData(slice, shiftX, sy);
        } catch (e) {}
      }
    }

    // RGB split
    ctx.globalCompositeOperation = "screen";

    ctx.fillStyle = "rgba(239,68,68,0.15)";

    ctx.fillRect(Math.sin(time * 15) * 4, 0, w, h);

    ctx.fillStyle = "rgba(6,182,212,0.15)";

    ctx.fillRect(Math.cos(time * 15) * -4, 0, w, h);

    ctx.globalCompositeOperation = "source-over";

    // Scanlines
    ctx.fillStyle = "rgba(255,255,255,0.06)";

    for (let y = 0; y < h; y += 4) {
      ctx.fillRect(0, y, w, 1);
    }

    // Telemetry
    ctx.fillStyle = "#22d3ee";

    ctx.font = "bold 13px monospace";

    ctx.textAlign = "left";

    ctx.fillText(
      `SIGNAL_CORRUPT: 0x${Math.floor(Math.random() * 0xffff)
        .toString(16)
        .toUpperCase()}`,
      16,
      28,
    );

    ctx.fillStyle = "#ef4444";

    ctx.fillText("WARN: BUFFER_OVERFLOW // [SYSTEM_OVERRIDE]", 16, 46);

    ctx.restore();
  }

  // ==========================================================
  // SPACE EXPLORER
  // ==========================================================

  function drawSpaceExplorer(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;

    const cy = faceBox.y * h;

    const nebula = ctx.createRadialGradient(
      cx,
      cy,
      20,
      cx,
      cy,
      Math.max(w, h) * 0.7,
    );

    nebula.addColorStop(0, "rgba(59,130,246,0.05)");

    nebula.addColorStop(0.5, "rgba(147,51,234,0.12)");

    nebula.addColorStop(1, "rgba(15,23,42,0.35)");

    ctx.fillStyle = nebula;

    ctx.fillRect(0, 0, w, h);

    // Stars
    for (let i = 0; i < 24; i++) {
      const sx = (i * 137.5) % w;

      const sy = (i * 219.3) % h;

      const alpha = Math.sin(time * 4 + i) * 0.4 + 0.6;

      ctx.fillStyle = `rgba(255,255,255,${alpha})`;

      ctx.beginPath();

      ctx.arc(sx, sy, (i % 3) + 1, 0, Math.PI * 2);

      ctx.fill();
    }

    // Visor
    ctx.strokeStyle = "rgba(56,189,248,0.6)";

    ctx.lineWidth = 2;

    ctx.beginPath();

    ctx.arc(cx, cy, h * 0.28, Math.PI * 0.8, Math.PI * 0.2, true);

    ctx.stroke();

    // Telemetry
    ctx.fillStyle = "#38bdf8";

    ctx.font = "11px monospace";

    ctx.textAlign = "left";

    ctx.fillText("🚀 ORBIT: 408 KM | O2: 98.4%", cx - h * 0.22, cy - h * 0.3);

    ctx.fillText("RAD: NORMAL | GRAV: 0.00G", cx - h * 0.22, cy - h * 0.3 + 14);

    ctx.restore();
  }

  // ==========================================================
  // POSE EFFECTS ENGINE
  // Real-time body-motion reactive overlays anchored to the
  // live camera pose/motion tracking (motionEnergy + faceBox).
  // ==========================================================

  function drawGhostPoseAura(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;

    const cy = faceBox.y * h + faceBox.h * h * 0.85;

    const pulse = 0.35 + motionEnergy * 1.6 + Math.sin(time * 2.4) * 0.08;

    // Full-body spectral aura that flares with movement
    const aura = ctx.createRadialGradient(
      cx,
      cy,
      10,
      cx,
      cy,
      Math.max(w, h) * (0.28 + motionEnergy * 0.22),
    );

    aura.addColorStop(0, `rgba(167,243,208,${Math.min(0.55, 0.18 * pulse)})`);

    aura.addColorStop(0.5, `rgba(59,130,246,${Math.min(0.4, 0.12 * pulse)})`);

    aura.addColorStop(1, "transparent");

    ctx.fillStyle = aura;

    ctx.fillRect(0, 0, w, h);

    // Motion-reactive wisps: one per active motion cell
    ctx.shadowColor = "#a7f3d0";

    ctx.shadowBlur = 14;

    for (let i = 0; i < 24; i++) {
      if (motionGrid[i] < 3) continue;

      const wx = ((i % 6) + 0.5) * (w / 6);

      const wy = (Math.floor(i / 6) + 0.5) * (h / 4);

      const ws = 8 + motionGrid[i] * 1.2 + Math.sin(time * 5 + i) * 3;

      ctx.globalAlpha = Math.min(0.75, 0.16 + motionGrid[i] / 60);

      ctx.fillStyle = "#e0f2fe";

      ctx.beginPath();

      ctx.arc(wx, wy - Math.sin(time * 3 + i) * 8, ws, 0, Math.PI * 2);

      ctx.fill();
    }

    ctx.globalAlpha = 1;

    ctx.fillStyle = "rgba(224,242,254,0.9)";

    ctx.font = "11px monospace";

    ctx.textAlign = "left";

    ctx.fillText(
      `👻 POSE ENERGY ${(motionEnergy * 100).toFixed(0)}%`,
      16,
      h - 20,
    );

    ctx.restore();
  }

  function drawPoseFrameAlign(ctx, w, h, time) {
    ctx.save();

    // Frame alignment guides: rule of thirds
    ctx.strokeStyle = "rgba(56,189,248,0.35)";

    ctx.lineWidth = 1;

    for (let i = 1; i < 3; i++) {
      ctx.beginPath();

      ctx.moveTo((w * i) / 3, 0);

      ctx.lineTo((w * i) / 3, h);

      ctx.moveTo(0, (h * i) / 3);

      ctx.lineTo(w, (h * i) / 3);

      ctx.stroke();
    }

    // Pose alignment target: head anchor zone
    const cx = faceBox.x * w;

    const cy = faceBox.y * h;

    const rx = (faceBox.w * w) / 2;

    const ry = (faceBox.h * h) / 2;

    const centered =
      Math.abs(faceBox.x - 0.5) < 0.09 &&
      Math.abs(faceBox.y - 0.42) < 0.12 &&
      isFaceDetected;

    const zoneColor = centered ? "rgba(74,222,128,0.9)" : "rgba(250,204,21,0.9)";

    ctx.strokeStyle = zoneColor;

    ctx.lineWidth = 2.5;

    ctx.setLineDash([10, 8]);

    ctx.lineDashOffset = -time * 30;

    ctx.strokeRect(cx - rx * 1.5, cy - ry * 1.35, rx * 3, ry * 3.2);

    ctx.setLineDash([]);

    // Corner brackets tracking the head
    ctx.lineWidth = 3.5;

    const corners = [
      [-1, -1],
      [1, -1],
      [-1, 1],
      [1, 1],
    ];

    corners.forEach(([sx, sy]) => {
      const px = cx + sx * rx * 1.45;

      const py = cy + sy * ry * 1.5;

      ctx.beginPath();

      ctx.moveTo(px, py + sy * -18);

      ctx.lineTo(px, py);

      ctx.lineTo(px + sx * -18, py);

      ctx.stroke();
    });

    // Level meter + status
    ctx.fillStyle = "rgba(3,7,18,0.72)";

    ctx.fillRect(14, h - 46, Math.max(150, w * 0.3), 30);

    ctx.strokeStyle = "rgba(56,189,248,0.5)";

    ctx.lineWidth = 1;

    ctx.strokeRect(14, h - 46, Math.max(150, w * 0.3), 30);

    ctx.fillStyle = zoneColor;

    ctx.font = "bold 11px monospace";

    ctx.textAlign = "left";

    ctx.fillText(
      centered ? "✅ POSE ALIGNED — HOLD FRAME" : "🧭 ALIGN HEAD IN GUIDE ZONE",
      22,
      h - 33,
    );

    ctx.fillStyle = `rgba(56,189,248,${0.5 + Math.sin(time * 4) * 0.3})`;

    ctx.fillText(`FRAME ${(motionEnergy * 100).toFixed(0)}% MOTION`, 22, h - 21);

    ctx.restore();
  }

  function drawPumpkinPose(ctx, w, h, time) {
    ctx.save();

    // Halloween pumpkin energy ring around the body
    const cx = faceBox.x * w;

    const cy = faceBox.y * h + faceBox.h * h;

    const ringR = Math.max(w, h) * (0.3 + motionEnergy * 0.18);

    ctx.shadowColor = "#f97316";

    ctx.shadowBlur = 22;

    ctx.strokeStyle = `rgba(249,115,22,${0.35 + motionEnergy * 0.5})`;

    ctx.lineWidth = 5 + motionEnergy * 6;

    ctx.beginPath();

    ctx.ellipse(cx, cy, ringR, ringR * 0.35, 0, 0, Math.PI * 2);

    ctx.stroke();

    // Motion-sparked embers / leaves
    for (let i = 0; i < 24; i++) {
      if (motionGrid[i] < 2) continue;

      const lx = ((i % 6) + 0.5) * (w / 6) + Math.sin(time * 4 + i) * 10;

      const ly = (Math.floor(i / 6) + 0.5) * (h / 4) - ((time * 60 + i * 40) % 70);

      ctx.globalAlpha = Math.min(0.9, 0.25 + motionGrid[i] / 45);

      ctx.font = `${12 + motionGrid[i]}px sans-serif`;

      ctx.textAlign = "center";

      ctx.fillText(i % 3 === 0 ? "🎃" : i % 3 === 1 ? "🍃" : "✨", lx, ly);
    }

    ctx.globalAlpha = 1;

    // Jack-o-lantern glow on the face
    const glow = ctx.createRadialGradient(
      faceBox.x * w,
      faceBox.y * h,
      0,
      faceBox.x * w,
      faceBox.y * h,
      Math.max(w, h) * 0.24,
    );

    glow.addColorStop(0, "rgba(249,115,22,0.22)");

    glow.addColorStop(1, "transparent");

    ctx.fillStyle = glow;

    ctx.fillRect(0, 0, w, h);

    ctx.restore();
  }

  function drawWitchRitualPose(ctx, w, h, time) {
    ctx.save();

    const cx = faceBox.x * w;

    const cy = faceBox.y * h + faceBox.h * h * 1.1;

    const charge = Math.min(1, 0.25 + motionEnergy * 1.8);

    const R = Math.max(w, h) * 0.26;

    // Ritual circle charges with pose energy
    ctx.translate(cx, cy);

    ctx.rotate(time * (0.4 + charge * 1.4));

    ctx.shadowColor = "#a855f7";

    ctx.shadowBlur = 24 * charge;

    ctx.strokeStyle = `rgba(192,132,252,${0.3 + charge * 0.55})`;

    ctx.lineWidth = 4;

    ctx.beginPath();

    ctx.ellipse(0, 0, R, R * 0.32, 0, 0, Math.PI * 2);

    ctx.stroke();

    // Inner pentagram
    ctx.lineWidth = 2;

    ctx.beginPath();

    for (let i = 0; i <= 5; i++) {
      const a = (i * ((2 * Math.PI) / 5)) % (Math.PI * 2);

      const px = Math.cos(a) * R * 0.85;

      const py = Math.sin(a) * R * 0.27;

      if (i === 0) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    }

    ctx.stroke();

    ctx.rotate(-time * (0.4 + charge * 1.4));

    // Rune sparks rising with motion
    const runes = ["✦", "☾", "✧", "☠"];

    for (let i = 0; i < 10; i++) {
      const t = (time * (0.5 + charge) + i * 0.1) % 1;

      const ang = i * 0.63 + time;

      const sx = cx + Math.cos(ang) * R * (1 - t * 0.3);

      const sy = cy - t * h * 0.35;

      ctx.globalAlpha = (1 - t) * charge;

      ctx.fillStyle = "#e9d5ff";

      ctx.font = "14px sans-serif";

      ctx.textAlign = "center";

      ctx.fillText(runes[i % runes.length], sx, sy);
    }

    ctx.globalAlpha = 1;

    ctx.setTransform(1, 0, 0, 1, 0, 0);

    ctx.fillStyle = "rgba(233,213,255,0.85)";

    ctx.font = "11px monospace";

    ctx.textAlign = "left";

    ctx.fillText(
      `🪄 RITUAL CHARGE ${(charge * 100).toFixed(0)}%`,
      16,
      h - 20,
    );

    ctx.restore();
  }

  // ==========================================================
  // VR EFFECTS ENGINE
  // Immersive environments rendered over the live camera feed
  // with parallax layers reacting to face position (head-coupled
  // parallax = basic VR presence without a headset).
  // ==========================================================

  function drawVRNebula(ctx, w, h, time) {
    ctx.save();

    // Head-coupled parallax offset (VR presence cue)
    const px = (faceBox.x - 0.5) * w * 0.12;

    const py = (faceBox.y - 0.42) * h * 0.12;

    const neb = ctx.createRadialGradient(
      w * 0.5 + px,
      h * 0.45 + py,
      20,
      w * 0.5 + px,
      h * 0.45 + py,
      Math.max(w, h) * 0.75,
    );

    neb.addColorStop(0, "rgba(147,51,234,0.30)");

    neb.addColorStop(0.45, "rgba(59,130,246,0.20)");

    neb.addColorStop(1, "rgba(3,7,18,0.55)");

    ctx.fillStyle = neb;

    ctx.fillRect(0, 0, w, h);

    // Parallax starfield layers
    for (let layer = 0; layer < 3; layer++) {
      const depth = 0.02 + layer * 0.05;

      for (let i = 0; i < 22; i++) {
        const sx =
          ((i * 149.3 + layer * 57 + time * (8 + layer * 14)) % (w + 40) - 20) -
          px * (layer + 1);

        const sy =
          ((i * 211.7 + layer * 131) % (h + 20)) - 10 +
          py * (layer + 1) +
          Math.sin(time + i) * 3;

        ctx.globalAlpha = 0.3 + layer * 0.25;

        ctx.fillStyle = layer === 2 ? "#e0e7ff" : "#a5b4fc";

        ctx.beginPath();

        ctx.arc(sx, sy, 1 + (i % 3) * 0.7, 0, Math.PI * 2);

        ctx.fill();
      }
    }

    ctx.globalAlpha = 1;

    // VR HUD frame
    ctx.strokeStyle = "rgba(167,139,250,0.65)";

    ctx.lineWidth = 3;

    const m = 14;

    ctx.beginPath();

    ctx.roundRect(m, m, w - m * 2, h - m * 2, 26);

    ctx.stroke();

    ctx.fillStyle = "rgba(196,181,253,0.9)";

    ctx.font = "bold 11px monospace";

    ctx.textAlign = "left";

    ctx.fillText("🌌 VR NEBULA — HEAD PARALLAX ACTIVE", m + 16, m + 24);

    ctx.restore();
  }

  function drawHauntedForestVR(ctx, w, h, time) {
    ctx.save();

    const px = (faceBox.x - 0.5) * w * 0.1;

    const py = (faceBox.y - 0.42) * h * 0.1;

    // Night fog base
    const fog = ctx.createLinearGradient(0, h * 0.25, 0, h);

    fog.addColorStop(0, "rgba(15,23,42,0.45)");

    fog.addColorStop(1, "rgba(2,6,23,0.82)");

    ctx.fillStyle = fog;

    ctx.fillRect(0, 0, w, h);

    // Parallax dead trees (3 depth layers)
    for (let layer = 0; layer < 3; layer++) {
      const depth = 1 + layer;

      ctx.strokeStyle = `rgba(${20 + layer * 12}, ${16 + layer * 10}, ${30 + layer * 14}, ${0.55 + layer * 0.15})`;

      for (let t = 0; t < 5; t++) {
        const baseX =
          ((t * w) / 5 + w * 0.1 - px * depth + time * (layer * 4)) % (w + 160) -
          80;

        const treeH = h * (0.28 + layer * 0.14 + (t % 2) * 0.06);

        const sway = Math.sin(time * 1.2 + t * 2 + layer) * 6;

        ctx.lineWidth = 3 + layer * 2.5;

        ctx.beginPath();

        ctx.moveTo(baseX, h);

        ctx.quadraticCurveTo(baseX + sway, h - treeH * 0.6, baseX + sway * 1.6, h - treeH);

        // Branches
        for (let b = 1; b <= 2; b++) {
          const by = h - treeH * (0.45 + b * 0.22);

          ctx.moveTo(baseX + sway * b * 0.4, by);

          ctx.lineTo(baseX + (b % 2 === 0 ? 1 : -1) * (26 + layer * 10), by - 14);
        }

        ctx.stroke();
      }
    }

    // Floating spirits (Halloween ghosts)
    ghosts.forEach((g, i) => {
      g.x += g.speedX * 0.0012;

      g.y += g.speedY * 0.0012;

      if (g.x < 0.05 || g.x > 0.95) g.speedX *= -1;

      if (g.y < 0.1 || g.y > 0.9) g.speedY *= -1;

      const gx = g.x * w - px * 2;

      const gy = g.y * h - py * 2 + Math.sin(time * 2 + g.wobble) * 12;

      ctx.globalAlpha = g.alpha * (0.6 + 0.4 * Math.sin(time * 3 + i));

      ctx.fillStyle = "#cbd5e1";

      ctx.beginPath();

      ctx.arc(gx, gy, g.size * 0.4, Math.PI, 0);

      ctx.lineTo(gx + g.size * 0.4, gy + g.size * 0.45);

      for (let s = 0; s < 3; s++) {
        ctx.lineTo(
          gx + g.size * 0.4 - (s + 0.5) * (g.size * 0.26),
          gy + g.size * 0.45 - (s % 2 === 0 ? 8 : 0),
        );
      }

      ctx.closePath();

      ctx.fill();

      ctx.fillStyle = "#0f172a";

      ctx.beginPath();

      ctx.arc(gx - 6, gy - 4, 2.4, 0, Math.PI * 2);

      ctx.arc(gx + 6, gy - 4, 2.4, 0, Math.PI * 2);

      ctx.fill();
    });

    ctx.globalAlpha = 1;

    // Ground fog band
    const band = ctx.createLinearGradient(0, h * 0.7, 0, h);

    band.addColorStop(0, "transparent");

    band.addColorStop(1, "rgba(148,163,184,0.20)");

    ctx.fillStyle = band;

    ctx.fillRect(0, h * 0.7, w, h * 0.3);

    // Moon
    ctx.shadowColor = "#e2e8f0";

    ctx.shadowBlur = 30;

    ctx.fillStyle = "rgba(226,232,240,0.85)";

    ctx.beginPath();

    ctx.arc(w * 0.82 - px * 3, h * 0.16 - py * 3, 30, 0, Math.PI * 2);

    ctx.fill();

    ctx.shadowBlur = 0;

    ctx.fillStyle = "rgba(203,213,225,0.9)";

    ctx.font = "bold 11px monospace";

    ctx.textAlign = "left";

    ctx.fillText("🌲 VR HAUNTED FOREST — SPIRITS DETECTED", 16, h - 20);

    ctx.restore();
  }

  function drawVRCyberdeck(ctx, w, h, time) {
    ctx.save();

    const px = (faceBox.x - 0.5) * w * 0.14;

    const py = (faceBox.y - 0.42) * h * 0.14;

    // Perspective floor grid (parallax offset)
    ctx.strokeStyle = "rgba(34,211,238,0.35)";

    ctx.lineWidth = 1;

    const horizon = h * 0.62;

    for (let i = 0; i <= 10; i++) {
      const t = i / 10;

      const y = horizon + (h - horizon) * t * t;

      ctx.globalAlpha = 0.2 + t * 0.5;

      ctx.beginPath();

      ctx.moveTo(0, y + py * t);

      ctx.lineTo(w, y + py * t);

      ctx.stroke();
    }

    for (let i = -8; i <= 8; i++) {
      ctx.globalAlpha = 0.4;

      ctx.beginPath();

      ctx.moveTo(w / 2 + i * 18 - px, horizon);

      ctx.lineTo(w / 2 + i * w * 0.18 - px * 3, h);

      ctx.stroke();
    }

    ctx.globalAlpha = 1;

    // Holographic side panels
    const panelW = w * 0.2;

    const panelGrad = ctx.createLinearGradient(0, h * 0.2, 0, horizon);

    panelGrad.addColorStop(0, "rgba(34,211,238,0.16)");

    panelGrad.addColorStop(1, "rgba(34,211,238,0.02)");

    ctx.fillStyle = panelGrad;

    ctx.strokeStyle = "rgba(34,211,238,0.5)";

    [w * 0.04 - px, w * 0.76 - px].forEach((panelX) => {
      ctx.fillRect(panelX, h * 0.2 + py, panelW, horizon - h * 0.22);

      ctx.strokeRect(panelX, h * 0.2 + py, panelW, horizon - h * 0.22);

      ctx.fillStyle = "rgba(103,232,249,0.9)";

      ctx.font = "10px monospace";

      ctx.textAlign = "left";

      for (let l = 0; l < 5; l++) {
        ctx.fillText(
          `SYS[${l}] ${(Math.sin(time * 2 + l) * 40 + 55).toFixed(1)}%`,
          panelX + 8,
          h * 0.24 + py + l * 16,
        );
      }

      ctx.fillStyle = panelGrad;
    });

    // Reticle on face
    const cx = faceBox.x * w;

    const cy = faceBox.y * h;

    ctx.strokeStyle = `rgba(34,211,238,${0.5 + Math.sin(time * 5) * 0.3})`;

    ctx.lineWidth = 2;

    ctx.beginPath();

    ctx.arc(cx, cy, faceBox.w * w * 0.75, 0, Math.PI * 2);

    ctx.stroke();

    ctx.beginPath();

    ctx.moveTo(cx - 12, cy);

    ctx.lineTo(cx + 12, cy);

    ctx.moveTo(cx, cy - 12);

    ctx.lineTo(cx, cy + 12);

    ctx.stroke();

    ctx.fillStyle = "#22d3ee";

    ctx.font = "bold 11px monospace";

    ctx.textAlign = "left";

    ctx.fillText("🖥️ VR CYBERDECK — NEURAL LINK STABLE", 16, h - 20);

    ctx.restore();
  }

  function drawVRHauntedMansion(ctx, w, h, time) {
    ctx.save();

    const px = (faceBox.x - 0.5) * w * 0.1;

    const py = (faceBox.y - 0.42) * h * 0.1;

    // Stormy sky
    const sky = ctx.createLinearGradient(0, 0, 0, h);

    sky.addColorStop(0, "rgba(30,27,75,0.65)");

    sky.addColorStop(0.6, "rgba(67,26,60,0.45)");

    sky.addColorStop(1, "rgba(2,6,23,0.8)");

    ctx.fillStyle = sky;

    ctx.fillRect(0, 0, w, h);

    // Lightning flashes
    const flash = Math.sin(time * 1.3) > 0.994 || Math.sin(time * 2.7) > 0.997;

    if (flash) {
      ctx.fillStyle = "rgba(226,232,240,0.35)";

      ctx.fillRect(0, 0, w, h);
    }

    // Mansion silhouette with parallax
    const mx = w * 0.5 - px * 2.5;

    const my = h * 0.62 - py * 2.5;

    const mw = w * 0.44;

    ctx.fillStyle = "rgba(2,6,23,0.92)";

    ctx.fillRect(mx - mw / 2, my - h * 0.2, mw, h * 0.38);

    // Towers
    [
      [mx - mw * 0.42, h * 0.24],
      [mx + mw * 0.3, h * 0.28],
    ].forEach(([tx, th], idx) => {
      ctx.fillRect(tx, my - th, mw * 0.12, th + 10);

      ctx.beginPath();

      ctx.moveTo(tx - 6, my - th);

      ctx.lineTo(tx + mw * 0.06, my - th - 34);

      ctx.lineTo(tx + mw * 0.12 + 6, my - th);

      ctx.closePath();

      ctx.fill();
    });

    // Glowing windows
    ctx.shadowColor = "#f59e0b";

    ctx.shadowBlur = 16;

    for (let i = 0; i < 5; i++) {
      const lit = Math.sin(time * 3 + i * 2) > -0.3;

      ctx.fillStyle = lit ? "rgba(245,158,11,0.9)" : "rgba(120,53,15,0.6)";

      ctx.fillRect(
        mx - mw * 0.36 + i * mw * 0.16,
        my - h * 0.12,
        12,
        18,
      );
    }

    ctx.shadowBlur = 0;

    // Swarming bats with parallax
    bats.forEach((b, i) => {
      b.x += (b.speedX * 0.0011) % 1;

      b.y += b.speedY * 0.0009;

      if (b.x > 1.05) b.x = -0.05;

      if (b.x < -0.05) b.x = 1.05;

      if (b.y < 0.02 || b.y > 0.7) b.speedY *= -1;

      const bx = b.x * w - px * (2 + (i % 3));

      const by = b.y * h - py * 2 + Math.sin(time * 4 + b.wingPhase) * 10;

      const wing = Math.sin(time * 14 + b.wingPhase) * 0.5;

      ctx.fillStyle = "rgba(10,10,20,0.95)";

      ctx.beginPath();

      ctx.moveTo(bx, by);

      ctx.lineTo(bx - b.size * 0.6, by - b.size * (0.3 + wing * 0.3));

      ctx.lineTo(bx - b.size * 0.2, by + 2);

      ctx.lineTo(bx + b.size * 0.2, by + 2);

      ctx.lineTo(bx + b.size * 0.6, by - b.size * (0.3 - wing * 0.3));

      ctx.closePath();

      ctx.fill();
    });

    ctx.fillStyle = "rgba(254,215,170,0.9)";

    ctx.font = "bold 11px monospace";

    ctx.textAlign = "left";

    ctx.fillText("🏚️ VR HAUNTED MANOR — HALLOWEEN ENVIRONMENT", 16, h - 20);

    ctx.restore();
  }
}

  // Halloween Promotional Access UI Management
  function updatePromoAccessUI() {
    const halloweenPromoStatus = document.getElementById("halloweenPromoStatus");
    const promoAccessIndicator = document.getElementById("promoAccessIndicator");
    const erLicenseChip = document.getElementById("erLicenseChip");
    const erLicenseChipIcon = document.getElementById("erLicenseChipIcon");
    const erLicenseChipText = document.getElementById("erLicenseChipText");
    const erLicenseChipBtn = document.getElementById("erLicenseChipBtn");

    if (!window.WEBZONEBW_LICENSE) return;

    const hasPromoAccess = window.WEBZONEBW_LICENSE.hasPromoAccess();
    const hasPaidLicense = window.WEBZONEBW_LICENSE.hasActiveLicense();
    const promoActive = window.WEBZONEBW_LICENSE.getStatus() === "promo_access";

    if (hasPromoAccess || promoActive) {
      // Show promotional access
      if (halloweenPromoStatus) {
        halloweenPromoStatus.style.display = "block";
      }

      if (promoAccessIndicator) {
        promoAccessIndicator.textContent = "🎃 Halloween Access Active";
      }

      if (erLicenseChip) {
        erLicenseChip.classList.add("promo-active");
        erLicenseChipIcon.textContent = "🎃";
        erLicenseChipText.textContent = "Halloween Premium Access";
        erLicenseChipBtn.textContent = "Enjoy!";
        erLicenseChipBtn.style.background = "linear-gradient(135deg, #ff6b35, #7b2ff7)";
      }
    } else {
      // Hide promotional access
      if (halloweenPromoStatus) {
        halloweenPromoStatus.style.display = "none";
      }

      if (erLicenseChip) {
        erLicenseChip.classList.remove("promo-active");
        erLicenseChipIcon.textContent = hasPaidLicense ? "💎" : "🔒";
        erLicenseChipText.textContent = hasPaidLicense ? "Premium active — all premium lenses unlocked" : "One-time $5.99 lifetime license unlocks VR scenes, 3D pose tracking, and premium lenses";
        erLicenseChipBtn.textContent = hasPaidLicense ? "Manage" : "View $5.99 Offer";
        erLicenseChipBtn.style.background = "";
      }
    }
  }

  // Listen for license state changes
  if (window.WEBZONEBW_LICENSE) {
    window.WEBZONEBW_LICENSE.onStateChange(updatePromoAccessUI);
  }

  // Initialize UI when DOM is ready
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", updatePromoAccessUI);
  } else {
    updatePromoAccessUI();
  }

  // Stale top-level duplicate lens handlers removed to prevent ReferenceError
  // (currentFilter/erPerf/startRenderLoop are scoped inside initWebZoneERStudio).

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
      'ghost-aura': '👻 Ghost Aura',
      'spirit-possess': '👻 Spirit Possession',
      'phantom-veil': '👻 Phantom Veil',
      'pose-frame': '📸 Pose Frame',
      'pumpkin-pose': '🎃 Pumpkin Pose',
      'witch-ritual': '🧙 Witch Ritual',
      'vr-nebula': '🌌 VR Nebula',
      'haunted-forest': '🌲 Haunted Forest',
      'vr-cyberdeck': '🖥️ VR Cyberdeck',
      'vr-mansion': '🏚️ VR Mansion',
      'zombie-virus': '🧟 Zombie Virus',
      'undead-plague': '🧟 Undead Plague',
      'walking-dead': '🧟 Walking Dead',
      'dollar-rain': '💎 Dollar Rain',
      'celebrity-spotlight': '⭐ Celebrity Spotlight',
      'mother_care': '👶 Mother Care'
    };
    return names[filter] || filter;
  }

  // Show canvas toast notification
  function showCanvasToast(icon, text) {
    const toast = document.getElementById("canvasSwipeToast");
    if (toast) {
      const iconEl = toast.querySelector("#canvasSwipeIcon");
      const textEl = toast.querySelector("#canvasSwipeText");
      
      if (iconEl) iconEl.textContent = icon;
      if (textEl) textEl.textContent = text;
      
      toast.style.opacity = '1';
      toast.style.transform = 'translateY(0)';
      
      setTimeout(() => {
        toast.style.opacity = '0';
        toast.style.transform = 'translateY(20px)';
      }, 2000);
    }
  }

  // Initialize lens UI skipped — handled inside initWebZoneERStudio().

  // ==========================================================
  // SMART CATEGORY FILTERING
  // ==========================================================

  // Filter lens bubbles by category
  function filterLensByCategory(category) {
    const track = document.getElementById("snapLensTrack");
    if (!track) return;
    
    const bubbles = track.querySelectorAll(".er-lens-bubble");
    
    bubbles.forEach(bubble => {
      const filter = bubble.dataset.filter;
      
      // Show/hide based on category
      let shouldShow = true;
      
      if (category === 'smart') {
        shouldShow = ['cartoon', 'goldenhour', 'cinematic', 'studiohd', 'ai-background'];
      } else if (category === 'face') {
        shouldShow = ['sunglasses', 'halo', 'kawaii', 'cyberwarrior', 'noir', 'icefrost', 'mother_care', 'hershey', 'hershey-dark', 'hershey-caramel'];
      } else if (category === 'scene') {
        shouldShow = ['vintage90s', 'popart', 'cyberpunk', 'cinematic', 'glitch', 'space'];
      } else if (category === 'pose') {
        shouldShow = ['ghost-pose', 'ghost-aura', 'spirit-possess', 'phantom-veil', 'pose-frame', 'pumpkin-pose', 'witch-ritual'];
      } else if (category === 'vr') {
        shouldShow = ['vr-nebula', 'haunted-forest', 'vr-cyberdeck', 'vr-mansion'];
      } else if (category === 'zombie') {
        shouldShow = ['zombie-virus', 'undead-plague', 'walking-dead'];
      } else if (category === 'premium') {
        shouldShow = ['vr-nebula', 'haunted-forest', 'vr-cyberdeck', 'vr-mansion', 'dollar-rain', 'celebrity-spotlight'];
      } else if (category === 'all') {
        shouldShow = true;
      }
      
      bubble.style.display = shouldShow ? 'block' : 'none';
    });
  }

  // Update smart status text
  function updateSmartStatus(category) {
    const statusIcon = document.getElementById("smartStatusIcon");
    const statusText = document.getElementById("smartStatusText");
    const inventoryBadge = document.getElementById("smartInventoryBadge");
    
    if (!statusIcon || !statusText || !inventoryBadge) return;
    
    const statusMap = {
      'smart': { icon: '✨', text: 'Smart Adaptive: Ready', badge: '🌟 9 Smart Lenses' },
      'face': { icon: '👤', text: 'Face ER Mode: Active', badge: '👤 7 Face ER Lenses' },
      'scene': { icon: '🌍', text: 'Scene Mode: Active', badge: '🌍 6 Scene Lenses' },
      'pose': { icon: '🦴', text: 'Pose Mode: Active', badge: '🦴 7 Pose Lenses' },
      'vr': { icon: '🌌', text: 'VR Mode: Active', badge: '🌌 4 VR Environments' },
      'zombie': { icon: '🧟', text: 'Zombie Mode: Active', badge: '🧟 3 Zombie Lenses' },
      'premium': { icon: '💎', text: 'Premium Mode: Locked', badge: '💎 6 Premium Lenses' },
      'all': { icon: '✨', text: 'All Effects: Active', badge: '✨ 29 Total Lenses' }
    };
    
    const status = statusMap[category] || statusMap['smart'];
    statusIcon.textContent = status.icon;
    statusText.textContent = status.text;
    inventoryBadge.textContent = status.badge;
  }

  // Smart status initialized inside initWebZoneERStudio().

  // ==========================================================
  // MISSING FILTER FUNCTIONS
  // ==========================================================

  function drawStudioPortraitHD(ctx, w, h, time) {
    ctx.save();
    
    // Apply HD enhancement and studio lighting
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    
    // Enhance contrast and saturation
    for (let i = 0; i < data.length; i += 4) {
      // Increase contrast
      data[i] = Math.min(255, Math.max(0, (data[i] - 128) * 1.3 + 128));
      data[i + 1] = Math.min(255, Math.max(0, (data[i + 1] - 128) * 1.3 + 128));
      data[i + 2] = Math.min(255, Math.max(0, (data[i + 2] - 128) * 1.3 + 128));
      
      // Increase saturation
      const gray = (data[i] + data[i + 1] + data[i + 2]) / 3;
      data[i] = Math.min(255, gray + (data[i] - gray) * 1.2);
      data[i + 1] = Math.min(255, gray + (data[i + 1] - gray) * 1.2);
      data[i + 2] = Math.min(255, gray + (data[i + 2] - gray) * 1.2);
    }
    
    ctx.putImageData(imageData, 0, 0);
    
    // Add vignette effect
    const vignette = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, Math.max(w, h) * 0.8);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(0.7, 'rgba(0,0,0,0.1)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.4)');
    
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
    
    ctx.restore();
  }

  function drawPopArtMatrix(ctx, w, h, time) {
    ctx.save();
    
    // Create pop art effect with halftone dots
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    
    // Convert to high contrast
    for (let i = 0; i < data.length; i += 4) {
      const brightness = (data[i] + data[i + 1] + data[i + 2]) / 3;
      const threshold = 128;
      const value = brightness > threshold ? 255 : 0;
      
      data[i] = value;     // R
      data[i + 1] = value; // G
      data[i + 2] = value; // B
    }
    
    ctx.putImageData(imageData, 0, 0);
    
    // Add colorful halftone dots overlay
    const dotSize = 8;
    ctx.fillStyle = 'rgba(255, 0, 0, 0.3)';
    
    for (let x = 0; x < w; x += dotSize * 2) {
      for (let y = 0; y < h; y += dotSize * 2) {
        const brightness = Math.random();
        if (brightness > 0.5) {
          ctx.beginPath();
          ctx.arc(x + dotSize/2, y + dotSize/2, dotSize/2, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }
    
    ctx.restore();
  }

  function drawCyberpunkNeon(ctx, w, h, time) {
    ctx.save();
    
    // Create neon cyberpunk effect
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    
    // Enhance neon colors
    for (let i = 0; i < data.length; i += 4) {
      // Increase blues and purples
      data[i] = Math.min(255, data[i] * 0.8);     // R
      data[i + 1] = Math.min(255, data[i + 1] * 0.9); // G
      data[i + 2] = Math.min(255, data[i + 2] * 1.4); // B
    }
    
    ctx.putImageData(imageData, 0, 0);
    
    // Add neon glow overlay
    const glowGradient = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, Math.max(w, h) * 0.6);
    glowGradient.addColorStop(0, 'rgba(138, 43, 226, 0.3)');
    glowGradient.addColorStop(0.5, 'rgba(0, 191, 255, 0.2)');
    glowGradient.addColorStop(1, 'rgba(0, 0, 0, 0.1)');
    
    ctx.fillStyle = glowGradient;
    ctx.fillRect(0, 0, w, h);
    
    // Add scan lines
    ctx.strokeStyle = 'rgba(0, 255, 0, 0.1)';
    ctx.lineWidth = 1;
    
    for (let y = 0; y < h; y += 4) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      ctx.lineTo(w, y);
      ctx.stroke();
    }
    
    ctx.restore();
  }

  function drawCinematic35mm(ctx, w, h, time) {
    ctx.save();
    
    // Apply cinematic color grading
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    
    for (let i = 0; i < data.length; i += 4) {
      // Reduce saturation slightly
      const gray = (data[i] + data[i + 1] + data[i + 2]) / 3;
      data[i] = gray + (data[i] - gray) * 0.8;     // R
      data[i + 1] = gray + (data[i + 1] - gray) * 0.8; // G
      data[i + 2] = gray + (data[i + 2] - gray) * 0.8; // B
      
      // Add warm tint
      data[i] = Math.min(255, data[i] * 1.05);     // R
      data[i + 2] = Math.min(255, data[i + 2] * 0.95); // B
    }
    
    ctx.putImageData(imageData, 0, 0);
    
    // Add film grain
    ctx.fillStyle = 'rgba(0, 0, 0, 0.05)';
    const grainSize = 2;
    
    for (let x = 0; x < w; x += grainSize * 3) {
      for (let y = 0; y < h; y += grainSize * 3) {
        if (Math.random() > 0.7) {
          ctx.fillRect(x + Math.random() * grainSize, y + Math.random() * grainSize, grainSize, grainSize);
        }
      }
    }
    
    // Add vignette
    const vignette = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, Math.max(w, h) * 0.8);
    vignette.addColorStop(0, 'rgba(0,0,0,0)');
    vignette.addColorStop(0.8, 'rgba(0,0,0,0.2)');
    vignette.addColorStop(1, 'rgba(0,0,0,0.5)');
    
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, w, h);
    
    ctx.restore();
  }

  function drawDigitalGlitch(ctx, w, h, time) {
    ctx.save();
    
    // Create glitch effect
    const imageData = ctx.getImageData(0, 0, w, h);
    const data = imageData.data;
    
    // Random color channel shifting
    for (let i = 0; i < data.length; i += 4) {
      if (Math.random() > 0.95) {
        // Glitch: shift color channels
        const temp = data[i];
        data[i] = data[i + 1];
        data[i + 1] = data[i + 2];
        data[i + 2] = temp;
      }
    }
    
    ctx.putImageData(imageData, 0, 0);
    
    // Add scan lines
    ctx.strokeStyle = 'rgba(255, 0, 0, 0.1)';
    ctx.lineWidth = 1;
    
    for (let y = 0; y < h; y += 3) {
      if (Math.random() > 0.8) {
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(w, y);
        ctx.stroke();
      }
    }
    
    // Add static noise
    ctx.fillStyle = 'rgba(255, 255, 255, 0.02)';
    const noiseSize = 3;
    
    for (let x = 0; x < w; x += noiseSize * 4) {
      for (let y = 0; y < h; y += noiseSize * 4) {
        if (Math.random() > 0.9) {
          ctx.fillRect(x + Math.random() * noiseSize, y + Math.random() * noiseSize, noiseSize, noiseSize);
        }
      }
    }
    
    ctx.restore();
  }

  function drawSpaceExplorer(ctx, w, h, time) {
    ctx.save();
    
    // Create space atmosphere
    const spaceGradient = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, Math.max(w, h) * 0.8);
    spaceGradient.addColorStop(0, 'rgba(25, 25, 112, 0.3)');
    spaceGradient.addColorStop(0.5, 'rgba(0, 0, 139, 0.2)');
    spaceGradient.addColorStop(1, 'rgba(0, 0, 0, 0.4)');
    
    ctx.fillStyle = spaceGradient;
    ctx.fillRect(0, 0, w, h);
    
    // Add stars
    ctx.fillStyle = 'rgba(255, 255, 255, 0.8)';
    
    for (let i = 0; i < 50; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const size = Math.random() * 2 + 0.5;
      const twinkle = Math.sin(time * 3 + i) * 0.5 + 0.5;
      
      ctx.globalAlpha = twinkle;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    
    ctx.globalAlpha = 1;
    
    // Add nebula effect
    const nebula = ctx.createRadialGradient(
      w * 0.3, h * 0.3, 0,
      w * 0.3, h * 0.3, w * 0.4
    );
    nebula.addColorStop(0, 'rgba(138, 43, 226, 0.2)');
    nebula.addColorStop(0.5, 'rgba(30, 144, 255, 0.1)');
    nebula.addColorStop(1, 'transparent');
    
    ctx.fillStyle = nebula;
    ctx.fillRect(0, 0, w, h);
    
    ctx.restore();
  }

  function drawGhostPoseAura(ctx, w, h, time) {
    ctx.save();
    
    // Create ghostly aura around face
    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const radius = Math.max(w, h) * 0.4;
    
    // Animated ghost aura
    for (let i = 0; i < 3; i++) {
      const auraRadius = radius + Math.sin(time * 2 + i) * 20;
      const alpha = 0.1 - i * 0.03;
      
      const aura = ctx.createRadialGradient(cx, cy, 0, cx, cy, auraRadius);
      aura.addColorStop(0, `rgba(255, 255, 255, ${alpha})`);
      aura.addColorStop(0.5, `rgba(200, 200, 255, ${alpha * 0.5})`);
      aura.addColorStop(1, 'transparent');
      
      ctx.fillStyle = aura;
      ctx.fillRect(0, 0, w, h);
    }
    
    // Add floating particles
    ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
    
    for (let i = 0; i < 15; i++) {
      const angle = (time * 0.5 + i * Math.PI * 2 / 15) % (Math.PI * 2);
      const distance = 50 + Math.sin(time * 3 + i) * 30;
      const x = cx + Math.cos(angle) * distance;
      const y = cy + Math.sin(angle) * distance;
      const size = 2 + Math.sin(time * 4 + i) * 1;
      
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    
    ctx.restore();
  }

  function drawPoseFrameAlign(ctx, w, h, time) {
    ctx.save();
    
    // Create pose alignment frame
    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const frameW = faceBox.w * w * 0.8;
    const frameH = faceBox.h * h * 0.8;
    
    // Animated frame
    ctx.strokeStyle = `rgba(0, 255, 255, ${0.5 + Math.sin(time * 3) * 0.3})`;
    ctx.lineWidth = 3;
    ctx.setLineDash([10, 5]);
    ctx.lineDashOffset = time * 50;
    
    ctx.strokeRect(cx - frameW/2, cy - frameH/2, frameW, frameH);
    
    // Corner guides
    const cornerSize = 20;
    ctx.fillStyle = 'rgba(0, 255, 255, 0.8)';
    
    // Top-left corner
    ctx.fillRect(cx - frameW/2 - cornerSize/2, cy - frameH/2 - cornerSize/2, cornerSize/2, cornerSize/2);
    
    // Top-right corner
    ctx.fillRect(cx + frameW/2 - cornerSize/2, cy - frameH/2 - cornerSize/2, cornerSize/2, cornerSize/2);
    
    // Bottom-left corner
    ctx.fillRect(cx - frameW/2 - cornerSize/2, cy + frameH/2 - cornerSize/2, cornerSize/2, cornerSize/2);
    
    // Bottom-right corner
    ctx.fillRect(cx + frameW/2 - cornerSize/2, cy + frameH/2 - cornerSize/2, cornerSize/2, cornerSize/2);
    
    ctx.restore();
  }

  function drawPumpkinPose(ctx, w, h, time) {
    ctx.save();
    
    // Create pumpkin-themed pose effect
    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    
    // Pumpkin glow
    const pumpkinGlow = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.max(w, h) * 0.5);
    pumpkinGlow.addColorStop(0, 'rgba(255, 140, 0, 0.3)');
    pumpkinGlow.addColorStop(0.5, 'rgba(255, 69, 0, 0.2)');
    pumpkinGlow.addColorStop(1, 'transparent');
    
    ctx.fillStyle = pumpkinGlow;
    ctx.fillRect(0, 0, w, h);
    
    // Floating pumpkin particles
    ctx.fillStyle = 'rgba(255, 140, 0, 0.8)';
    
    for (let i = 0; i < 8; i++) {
      const angle = (time * 0.3 + i * Math.PI * 2 / 8) % (Math.PI * 2);
      const distance = 80 + Math.sin(time * 2 + i) * 40;
      const x = cx + Math.cos(angle) * distance;
      const y = cy + Math.sin(angle) * distance;
      const size = 15 + Math.sin(time * 4 + i) * 5;
      
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    
    ctx.restore();
  }

  function drawWitchRitualPose(ctx, w, h, time) {
    ctx.save();
    
    // Create witch ritual circle
    const cx = faceBox.x * w;
    const cy = faceBox.y * h;
    const radius = Math.max(w, h) * 0.4;
    
    // Ritual circle
    ctx.strokeStyle = 'rgba(128, 0, 128, 0.6)';
    ctx.lineWidth = 2;
    ctx.setLineDash([15, 10]);
    ctx.lineDashOffset = time * 30;
    
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.stroke();
    
    // Mystic symbols
    ctx.fillStyle = 'rgba(128, 0, 128, 0.8)';
    ctx.font = '20px Arial';
    
    for (let i = 0; i < 6; i++) {
      const angle = (time * 0.2 + i * Math.PI * 2 / 6) % (Math.PI * 2);
      const x = cx + Math.cos(angle) * radius;
      const y = cy + Math.sin(angle) * radius;
      
      ctx.fillText('✦', x - 10, y + 7);
    }
    
    // Center symbol
    ctx.fillText('🔮', cx - 12, cy + 8);
    
    ctx.restore();
  }

  function drawVRNebula(ctx, w, h, time) {
    ctx.save();
    
    // Create VR nebula environment
    const nebulaGradient = ctx.createRadialGradient(w/2, h/2, 0, w/2, h/2, Math.max(w, h));
    nebulaGradient.addColorStop(0, 'rgba(138, 43, 226, 0.4)');
    nebulaGradient.addColorStop(0.3, 'rgba(30, 144, 255, 0.3)');
    nebulaGradient.addColorStop(0.6, 'rgba(0, 191, 255, 0.2)');
    nebulaGradient.addColorStop(1, 'rgba(0, 0, 0, 0.6)');
    
    ctx.fillStyle = nebulaGradient;
    ctx.fillRect(0, 0, w, h);
    
    // Add stars
    ctx.fillStyle = 'rgba(255, 255, 255, 0.9)';
    
    for (let i = 0; i < 100; i++) {
      const x = Math.random() * w;
      const y = Math.random() * h;
      const size = Math.random() * 1.5 + 0.5;
      const twinkle = Math.sin(time * 2 + i * 0.1) * 0.5 + 0.5;
      
      ctx.globalAlpha = twinkle;
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    
    ctx.globalAlpha = 1;
    
    // Add nebula clouds
    for (let i = 0; i < 5; i++) {
      const cloudX = (Math.sin(time * 0.1 + i) * 0.3 + 0.5) * w;
      const cloudY = (Math.cos(time * 0.15 + i) * 0.3 + 0.5) * h;
      const cloudRadius = Math.random() * 100 + 50;
      
      const cloud = ctx.createRadialGradient(cloudX, cloudY, 0, cloudX, cloudY, cloudRadius);
      cloud.addColorStop(0, 'rgba(138, 43, 226, 0.2)');
      cloud.addColorStop(0.5, 'rgba(30, 144, 255, 0.1)');
      cloud.addColorStop(1, 'transparent');
      
      ctx.fillStyle = cloud;
      ctx.fillRect(0, 0, w, h);
    }
    
    ctx.restore();
  }

  function drawHauntedForestVR(ctx, w, h, time) {
    ctx.save();
    
    // Create haunted forest atmosphere
    const forestGradient = ctx.createLinearGradient(0, 0, 0, h);
    forestGradient.addColorStop(0, 'rgba(0, 20, 0, 0.6)');
    forestGradient.addColorStop(0.5, 'rgba(0, 40, 0, 0.4)');
    forestGradient.addColorStop(1, 'rgba(0, 0, 0, 0.7)');
    
    ctx.fillStyle = forestGradient;
    ctx.fillRect(0, 0, w, h);
    
    // Add fog/mist
    ctx.fillStyle = 'rgba(200, 200, 200, 0.1)';
    
    for (let i = 0; i < 3; i++) {
      const fogY = (Math.sin(time * 0.5 + i) * 0.3 + 0.5) * h;
      const fogHeight = 100 + Math.sin(time * 2 + i) * 50;
      
      ctx.fillRect(0, fogY - fogHeight/2, w, fogHeight);
    }
    
    // Add floating particles (spores/ash)
    ctx.fillStyle = 'rgba(100, 50, 0, 0.6)';
    
    for (let i = 0; i < 30; i++) {
      const x = Math.random() * w;
      const y = (time * 20 + i * 50) % h;
      const size = Math.random() * 3 + 1;
      
      ctx.beginPath();
      ctx.arc(x, y, size, 0, Math.PI * 2);
      ctx.fill();
    }
    
    ctx.restore();
  }

  // ==========================================================
