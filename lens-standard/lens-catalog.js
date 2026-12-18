/* ==========================================================
   WEBZONEBW — STANDARD LENS CATALOG (SINGLE SOURCE OF NAMES)
   ER Studio canonical lens naming + registration contract.
   ==========================================================
   Every lens entry follows the standard schema:
      id          : kebab-case, MUST end with "-lens"
      filterId    : runtime filter id in js/halloween.js (allFilterConfigs)
      name        : display name shown in hub cards and lens tray
      category    : face | scene | pose | magazine
      package     : proposed package group (essential|portrait|cinematic|beauty|seasonal|experimental)
      packageOrder: order within package for consistent card sorting
      isPremium   : true = requires paid license or 24-hour entitlement
      featured    : true = shown in hero/featured section
      status      : active | draft | retired
      visibility  : public | private
      strength    : effect intensity 0-1
      description : human-readable description (max 200 chars)
      featurePackId: feature pack id for promo/purchase grouping
      effects     : list of effect tags
      qaStatus    : pending | passed | failed (per lens quality standards)
      previewImage: package preview image path
   This module is the standard call target for the Studio:
      window.WebZoneBW.StandardLens.get(lensId)
      window.WebZoneBW.StandardLens.register(filterManager)
   ========================================================== */

"use strict";

const STANDARD_LENS_CATALOG = [
  // =========================================================
  // A. ESSENTIAL COLLECTION — everyday filters & enhancement
  // =========================================================
  { id: "goldenhour-lens", filterId: "goldenhour", name: "Golden Hour", icon: "🌟", category: "face", package: "essential", packageOrder: 1, isPremium: false, featured: true, status: "active", visibility: "public", strength: 1.0, description: "Warm California sunset rim light and golden skin glow", featurePackId: null, effects: ["Face ER", "Lighting"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/essential-collection.webp" },
  { id: "vintage90s-lens", filterId: "vintage90s", name: "Retro 90s", icon: "🎞️", category: "scene", package: "essential", packageOrder: 2, isPremium: false, featured: false, status: "active", visibility: "public", strength: 0.8, description: "Warm Kodak Portra analog grain with soft vignette", featurePackId: null, effects: ["Scene", "Retro"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/essential-collection.webp" },
  { id: "noir-lens", filterId: "noir", name: "Leica Noir", icon: "🖤", category: "scene", package: "essential", packageOrder: 3, isPremium: false, featured: false, status: "active", visibility: "public", strength: 0.9, description: "High-contrast silver gelatin black-and-white 35mm film", featurePackId: null, effects: ["Scene", "Black & White"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/essential-collection.webp" },
  { id: "cinematic-lens", filterId: "cinematic", name: "35mm Film", icon: "🎬", category: "scene", package: "essential", packageOrder: 4, isPremium: false, featured: false, status: "active", visibility: "public", strength: 0.8, description: "Anamorphic widescreen teal & orange color grade", featurePackId: null, effects: ["Scene", "Film Grain"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/essential-collection.webp" },
  { id: "volcanic-lava-lens", filterId: "volcanic-lava", name: "Volcanic Lava", icon: "🌋", category: "scene", package: "essential", packageOrder: 5, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Warm lava color grade with drifting ember sparks and heat shimmer", featurePackId: null, effects: ["Scene", "Lava"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/essential-collection.webp" },
  { id: "space-lens", filterId: "space", name: "Deep Space", icon: "🚀", category: "scene", package: "essential", packageOrder: 6, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Starlight nebula cosmic aura with drifting stardust", featurePackId: null, effects: ["Scene", "Cosmic"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/essential-collection.webp" },
  { id: "sunglasses-lens", filterId: "sunglasses", name: "Aviators", icon: "🕶️", category: "face", package: "essential", packageOrder: 7, isPremium: false, featured: true, status: "active", visibility: "public", strength: 1.0, description: "Ray-Ban aviator sunglasses with reflective lens shimmer", featurePackId: null, effects: ["Face ER", "Sunglasses"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/essential-collection.webp" },
  { id: "hershey-lens", filterId: "hershey", name: "HERSHEY", icon: "🍫", category: "face", package: "essential", packageOrder: 8, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "HERSHEY Movie Launch — soft warm chocolate glow", featurePackId: "hershey-movie", effects: ["Face ER", "Hershey"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/essential-collection.webp" },
  { id: "hershey-dark-lens", filterId: "hershey-dark", name: "HERSHEY Dark", icon: "🍫", category: "face", package: "essential", packageOrder: 9, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "HERSHEY Movie Launch — deep cocoa cinematic finish", featurePackId: "hershey-movie", effects: ["Face ER", "Hershey"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/essential-collection.webp" },
  { id: "hershey-caramel-lens", filterId: "hershey-caramel", name: "HERSHEY Caramel", icon: "🍯", category: "face", package: "essential", packageOrder: 10, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "HERSHEY Movie Launch — golden caramel glow", featurePackId: "hershey-movie", effects: ["Face ER", "Hershey"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/essential-collection.webp" },

  // =========================================================
  // B. PROFESSIONAL PORTRAIT COLLECTION — polished portraits
  // =========================================================
  { id: "luxury-studio-lens", filterId: "luxury-studio", name: "Luxury Studio", icon: "💎", category: "scene", package: "portrait", packageOrder: 1, isPremium: true, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "High-end photography studio with professional lighting", featurePackId: "premium-environments", effects: ["Scene", "Premium"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/professional-portrait.webp" },
  { id: "exotic-location-lens", filterId: "exotic-location", name: "Exotic Location", icon: "🏝️", category: "scene", package: "portrait", packageOrder: 2, isPremium: true, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Exotic travel destinations with perfect lighting", featurePackId: "premium-environments", effects: ["Scene", "Premium"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/professional-portrait.webp" },
  { id: "watercolor-art-lens", filterId: "watercolor-art", name: "Watercolor Art", icon: "🎨", category: "scene", package: "portrait", packageOrder: 3, isPremium: true, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Artistic watercolor painting backgrounds", featurePackId: null, effects: ["Background", "Art"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/professional-portrait.webp" },

  // =========================================================
  // C. CREATIVE & CINEMATIC COLLECTION — artistic & cinematic
  // =========================================================
  { id: "glitch-lens", filterId: "glitch", name: "Glitch FX", icon: "⚡", category: "scene", package: "cinematic", packageOrder: 1, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "RGB channel chromatic aberration and scanline shifts", featurePackId: null, effects: ["Scene", "Glitch"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/cinematic-collection.webp" },
  { id: "cyberpunk-city-lens", filterId: "cyberpunk-city", name: "Cyberpunk City", icon: "🌃", category: "scene", package: "cinematic", packageOrder: 2, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Neon-lit futuristic city with rain and holographic elements", featurePackId: null, effects: ["Scene", "Cyberpunk"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/cinematic-collection.webp" },
  { id: "cosmic-nebula-lens", filterId: "cosmic-nebula", name: "Cosmic Nebula", icon: "🌌", category: "scene", package: "cinematic", packageOrder: 3, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Space nebula with stars, galaxies, and cosmic dust", featurePackId: null, effects: ["Scene", "Nebula"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/cinematic-collection.webp" },
  { id: "horror-movie-lens", filterId: "horror-movie", name: "Horror Movie", icon: "🎬", category: "scene", package: "cinematic", packageOrder: 4, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Classic horror movie color grading", featurePackId: null, effects: ["Scene", "Cinema"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/cinematic-collection.webp" },
  { id: "slasher-flick-lens", filterId: "slasher-flick", name: "Slasher Flick", icon: "🎬", category: "scene", package: "cinematic", packageOrder: 5, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "80s slasher film visual style", featurePackId: null, effects: ["Scene", "Cinema"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/cinematic-collection.webp" },
  { id: "psychological-horror-lens", filterId: "psychological-horror", name: "Psychological Horror", icon: "🎬", category: "scene", package: "cinematic", packageOrder: 6, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Dark psychological thriller atmosphere", featurePackId: null, effects: ["Scene", "Cinema"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/cinematic-collection.webp" },

  // =========================================================
  // D. BEAUTY & MAKEUP COLLECTION — cosmetic enhancement
  // =========================================================
  { id: "mother-care-lens", filterId: "mother_care", name: "Mother Care", icon: "👶", category: "face", package: "beauty", packageOrder: 1, isPremium: false, featured: true, status: "active", visibility: "public", strength: 1.0, description: "Polished maternal care effect around forehead/upper-face", featurePackId: null, effects: ["Beauty", "Maternal Care"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/beauty-makeup.webp" },

  // =========================================================
  // E. SEASONAL & SPECIAL EFFECTS — themed & experimental
  // =========================================================
  { id: "halo-lens", filterId: "halo", name: "Angel Halo", icon: "👑", category: "face", package: "seasonal", packageOrder: 1, isPremium: true, featured: true, status: "active", visibility: "public", strength: 1.0, description: "Floating neon gold angelic halo with sacred geometry", featurePackId: null, effects: ["Face ER", "Halo"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "witch-ritual-lens", filterId: "witch-ritual", name: "Witch Ritual", icon: "🪄", category: "pose", package: "seasonal", packageOrder: 2, isPremium: true, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Halloween magic circle that charges with your pose energy", featurePackId: null, effects: ["Pose", "Halloween"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "haunted-forest-lens", filterId: "haunted-forest", name: "Haunted Forest", icon: "🌲", category: "scene", package: "seasonal", packageOrder: 3, isPremium: true, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Immersive foggy Halloween forest environment with floating spirits", featurePackId: null, effects: ["Scene", "Halloween"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "vr-cyberdeck-lens", filterId: "vr-cyberdeck", name: "VR Cyberdeck", icon: "🖥️", category: "scene", package: "seasonal", packageOrder: 4, isPremium: true, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Full VR headset HUD environment with live telemetry grid", featurePackId: null, effects: ["VR", "Cyberdeck"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "vr-mansion-lens", filterId: "vr-mansion", name: "VR Haunted Manor", icon: "🏚️", category: "scene", package: "seasonal", packageOrder: 5, isPremium: true, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Halloween VR haunted manor environment with drifting phantoms", featurePackId: null, effects: ["VR", "Haunted"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "pumpkin-pose-lens", filterId: "pumpkin-pose", name: "Pumpkin Pose", icon: "🎃", category: "pose", package: "seasonal", packageOrder: 6, isPremium: true, featured: true, status: "active", visibility: "public", strength: 1.0, description: "Halloween pumpkin pose-reactive face tracking", featurePackId: null, effects: ["Pose", "Halloween"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "ghost-pose-lens", filterId: "ghost-pose", name: "Ghost Pose", icon: "👻", category: "pose", package: "seasonal", packageOrder: 7, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Spectral aura that flares with real-time body movement", featurePackId: null, effects: ["Pose", "Spectral"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "ghost-aura-lens", filterId: "ghost-aura", name: "Ghost Aura", icon: "👻", category: "face", package: "seasonal", packageOrder: 8, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Translucent spectral aura with ethereal glow", featurePackId: null, effects: ["Face ER", "Ghost"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "spirit-possess-lens", filterId: "spirit-possess", name: "Spirit Possession", icon: "👻", category: "face", package: "seasonal", packageOrder: 9, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Possessed ghost face with glowing eyes", featurePackId: null, effects: ["Face ER", "Ghost"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "phantom-veil-lens", filterId: "phantom-veil", name: "Phantom Veil", icon: "👻", category: "face", package: "seasonal", packageOrder: 10, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Mysterious phantom mist around face", featurePackId: null, effects: ["Face ER", "Ghost"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "zombie-virus-lens", filterId: "zombie-virus", name: "Zombie Virus", icon: "🧟", category: "face", package: "seasonal", packageOrder: 11, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Zombie virus infection with rotting skin", featurePackId: null, effects: ["Face ER", "Zombie"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "undead-plague-lens", filterId: "undead-plague", name: "Undead Plague", icon: "🧟", category: "face", package: "seasonal", packageOrder: 12, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Undead plague victim with decaying features", featurePackId: null, effects: ["Face ER", "Zombie"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "walking-dead-lens", filterId: "walking-dead", name: "Walking Dead", icon: "🧟", category: "face", package: "seasonal", packageOrder: 13, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Zombie apocalypse survivor look", featurePackId: null, effects: ["Face ER", "Zombie"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "witch-curse-lens", filterId: "witch-curse", name: "Witch Curse", icon: "🔮", category: "face", package: "seasonal", packageOrder: 14, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Dark witch curse with glowing eyes", featurePackId: null, effects: ["Face ER", "Witch"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "spell-caster-lens", filterId: "spell-caster", name: "Spell Caster", icon: "🔮", category: "face", package: "seasonal", packageOrder: 15, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Powerful witch casting dark magic", featurePackId: null, effects: ["Face ER", "Witch"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "potion-master-lens", filterId: "potion-master", name: "Potion Master", icon: "🔮", category: "face", package: "seasonal", packageOrder: 16, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Witch brewing mysterious potions", featurePackId: null, effects: ["Face ER", "Witch"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "pumpkin-face-lens", filterId: "pumpkin-face", name: "Pumpkin Face", icon: "🎃", category: "face", package: "seasonal", packageOrder: 17, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Classic jack-o-lantern pumpkin face", featurePackId: null, effects: ["Face ER", "Pumpkin"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "carved-pumpkin-lens", filterId: "carved-pumpkin", name: "Carved Pumpkin", icon: "🎃", category: "face", package: "seasonal", packageOrder: 18, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Intricately carved pumpkin features", featurePackId: null, effects: ["Face ER", "Pumpkin"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "pumpkin-king-lens", filterId: "pumpkin-king", name: "Pumpkin King", icon: "🎃", category: "face", package: "seasonal", packageOrder: 19, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Regal pumpkin king with crown", featurePackId: null, effects: ["Face ER", "Pumpkin"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "skull-face-lens", filterId: "skull-face", name: "Skull Face", icon: "💀", category: "face", package: "seasonal", packageOrder: 20, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Human skull transformation", featurePackId: null, effects: ["Face ER", "Skull"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "death-mask-lens", filterId: "death-mask", name: "Death Mask", icon: "💀", category: "face", package: "seasonal", packageOrder: 21, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Ancient death mask with bone details", featurePackId: null, effects: ["Face ER", "Skull"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "reaper-essence-lens", filterId: "reaper-essence", name: "Reaper Essence", icon: "💀", category: "face", package: "seasonal", packageOrder: 22, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Grim reaper spectral essence", featurePackId: null, effects: ["Face ER", "Skull"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "devil-horns-lens", filterId: "devil-horns", name: "Devil Horns", icon: "😈", category: "face", package: "seasonal", packageOrder: 23, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Sharp devil horns and red eyes", featurePackId: null, effects: ["Face ER", "Devil"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "demon-possession-lens", filterId: "demon-possession", name: "Demon Possession", icon: "😈", category: "face", package: "seasonal", packageOrder: 24, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Full demon possession transformation", featurePackId: null, effects: ["Face ER", "Devil"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "hellfire-eyes-lens", filterId: "hellfire-eyes", name: "Hellfire Eyes", icon: "😈", category: "face", package: "seasonal", packageOrder: 25, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Burning hellfire eyes and dark aura", featurePackId: null, effects: ["Face ER", "Devil"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "monster-fangs-lens", filterId: "monster-fangs", name: "Monster Fangs", icon: "👹", category: "face", package: "seasonal", packageOrder: 26, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Sharp monster fangs and beastly features", featurePackId: null, effects: ["Face ER", "Monster"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "beast-roar-lens", filterId: "beast-roar", name: "Beast Roar", icon: "👹", category: "face", package: "seasonal", packageOrder: 27, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Ferocious beast face with angry expression", featurePackId: null, effects: ["Face ER", "Monster"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "creature-horns-lens", filterId: "creature-horns", name: "Creature Horns", icon: "👹", category: "face", package: "seasonal", packageOrder: 28, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Dark creature horns and demonic features", featurePackId: null, effects: ["Face ER", "Monster"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "neon-horror-lens", filterId: "neon-horror", name: "Neon Horror", icon: "💀", category: "face", package: "seasonal", packageOrder: 29, isPremium: true, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Combined face transformation and haunting neon scene", featurePackId: null, effects: ["Face ER", "Horror"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "vampire-curse-lens", filterId: "vampire-curse", name: "Vampire Curse", icon: "🧛", category: "face", package: "seasonal", packageOrder: 30, isPremium: true, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Vampire transformation with fangs and pale skin", featurePackId: null, effects: ["Face ER", "Horror"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },
  { id: "werewolf-transformation-lens", filterId: "werewolf-transformation", name: "Werewolf Transformation", icon: "🐺", category: "face", package: "seasonal", packageOrder: 31, isPremium: true, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Werewolf transformation during full moon", featurePackId: null, effects: ["Face ER", "Horror"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/seasonal-effects.webp" },

  // =========================================================
  // F. EXPERIMENTAL COLLECTION — advanced visual experiments
  // =========================================================
  { id: "quantum-horror-lens", filterId: "quantum-horror", name: "Quantum Horror", icon: "⚡", category: "scene", package: "experimental", packageOrder: 1, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Reality-bending quantum horror effects", featurePackId: null, effects: ["Experimental", "Quantum"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
  { id: "dimensional-rip-lens", filterId: "dimensional-rip", name: "Dimensional Rip", icon: "⚡", category: "scene", package: "experimental", packageOrder: 2, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Tear in reality with visual distortion", featurePackId: null, effects: ["Experimental", "Distortion"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
  { id: "void-exposure-lens", filterId: "void-exposure", name: "Void Exposure", icon: "⚡", category: "scene", package: "experimental", packageOrder: 3, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Cosmic void exposure with energy bursts", featurePackId: null, effects: ["Experimental", "Void"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
  { id: "bokeh-blur-lens", filterId: "bokeh-blur", name: "Bokeh Blur", icon: "✨", category: "scene", package: "experimental", packageOrder: 4, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Professional camera bokeh effect with depth of field", featurePackId: null, effects: ["Camera", "Bokeh"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
  { id: "cinematic-lighting-lens", filterId: "cinematic-lighting", name: "Cinematic Lighting", icon: "💡", category: "scene", package: "experimental", packageOrder: 5, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Professional cinematic lighting effects", featurePackId: null, effects: ["Camera", "Lighting"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
  { id: "auto-enhance-lens", filterId: "auto-enhance", name: "Auto Enhance", icon: "🔧", category: "scene", package: "experimental", packageOrder: 6, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "AI-powered automatic enhancement of video quality", featurePackId: null, effects: ["Camera", "AI"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
  { id: "auto-detect-lens", filterId: "auto-detect", name: "Auto Detect", icon: "🤖", category: "scene", package: "experimental", packageOrder: 7, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "AI automatically detects environment and applies optimal background effects", featurePackId: null, effects: ["Smart", "AI"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
  { id: "portrait-studio-lens", filterId: "portrait-studio", name: "Portrait Studio", icon: "📸", category: "scene", package: "experimental", packageOrder: 8, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Professional portrait studio with perfect lighting and background blur", featurePackId: null, effects: ["Smart", "Portrait"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
  { id: "cinematic-mode-lens", filterId: "cinematic-mode", name: "Cinematic Mode", icon: "🎬", category: "scene", package: "experimental", packageOrder: 9, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Cinematic background effects with depth and atmosphere", featurePackId: null, effects: ["Smart", "Cinema"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
  { id: "enchanted-forest-lens", filterId: "enchanted-forest", name: "Enchanted Forest", icon: "🌲", category: "scene", package: "experimental", packageOrder: 10, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Mystical forest with floating particles and magical atmosphere", featurePackId: null, effects: ["Background", "Forest"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
  { id: "tropical-beach-lens", filterId: "tropical-beach", name: "Tropical Beach", icon: "🏖️", category: "scene", package: "experimental", packageOrder: 11, isPremium: false, featured: false, status: "draft", visibility: "public", strength: 1.0, description: "Paradise beach with crystal clear water and sunset sky", featurePackId: null, effects: ["Background", "Beach"], qaStatus: "pending", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },

  // =========================================================
  // POSE & VR COLLECTION
  // =========================================================
  { id: "pose-frame-lens", filterId: "pose-frame", name: "Pose Align", icon: "📸", category: "pose", package: "experimental", packageOrder: 12, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Body pose alignment guide for perfect framing", featurePackId: null, effects: ["Pose", "Alignment"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
  { id: "vr-nebula-lens", filterId: "vr-nebula", name: "VR Nebula", icon: "🪐", category: "scene", package: "experimental", packageOrder: 13, isPremium: false, featured: false, status: "active", visibility: "public", strength: 1.0, description: "Immersive VR nebula environment with parallax starfield", featurePackId: null, effects: ["VR", "Nebula"], qaStatus: "passed", previewImage: "public/assets/images/er/lens-packages/experimental-collection.webp" },
];

/* ---------- Standard call API ---------- */

function getLens(lensId) {
  return STANDARD_LENS_CATALOG.find((lens) => lens.id === lensId) || null;
}

function getLensByFilter(filterId) {
  return STANDARD_LENS_CATALOG.find((lens) => lens.filterId === filterId) || null;
}

function listLenses(category) {
  if (!category) return STANDARD_LENS_CATALOG.slice();
  return STANDARD_LENS_CATALOG.filter((lens) => lens.category === category);
}

function listLensesByPackage(packageName) {
  if (!packageName) return STANDARD_LENS_CATALOG.slice();
  return STANDARD_LENS_CATALOG.filter((lens) => lens.package === packageName);
}

function listPackages() {
  const packages = {};
  STANDARD_LENS_CATALOG.forEach((lens) => {
    if (!packages[lens.package]) {
      packages[lens.package] = {
        name: lens.package,
        lenses: [],
        premiumCount: 0,
        freeCount: 0,
      };
    }
    packages[lens.package].lenses.push(lens);
    if (lens.isPremium) {
      packages[lens.package].premiumCount++;
    } else {
      packages[lens.package].freeCount++;
    }
  });
  return packages;
}

function validateCatalog() {
  const problems = [];
  const seenIds = new Set();
  for (const lens of STANDARD_LENS_CATALOG) {
    if (!/^([a-z0-9]+-)*[a-z0-9]+$/.test(lens.id)) problems.push(`${lens.id}: id is not kebab-case`);
    if (!lens.id.endsWith("-lens")) problems.push(`${lens.id}: standard ids must end with "-lens"`);
    if (seenIds.has(lens.id)) problems.push(`${lens.id}: duplicate id`);
    seenIds.add(lens.id);
    if (!lens.filterId) problems.push(`${lens.id}: missing filterId`);
    if (!lens.name) problems.push(`${lens.id}: missing standard name`);
    if (!lens.category) problems.push(`${lens.id}: missing category`);
    if (!lens.package) problems.push(`${lens.id}: missing package assignment`);
  }
  return { valid: problems.length === 0, problems };
}

/* Standard registration contract (filter-manager compatible) */
function registerStandardLensFilters(filterManager) {
  if (!filterManager || typeof filterManager.registerFilter !== "function") {
    console.warn("[StandardLens] Filter manager not available");
    return false;
  }
  STANDARD_LENS_CATALOG.forEach((lens) => {
    filterManager.registerFilter({
      id: lens.filterId,
      name: lens.name,
      icon: lens.icon,
      category: lens.category,
      strength: lens.strength,
      description: lens.description,
      package: lens.package,
      isPremium: lens.isPremium,
    });
    console.log(`[StandardLens] Registered: ${lens.name} (${lens.id} → ${lens.filterId})`);
  });
  return true;
}

/* ---------- Exports ---------- */

if (typeof module !== "undefined" && module.exports) {
  module.exports = { STANDARD_LENS_CATALOG, getLens, getLensByFilter, listLenses, listLensesByPackage, listPackages, validateCatalog, registerStandardLensFilters };
}

if (typeof window !== "undefined") {
  window.WebZoneBW = window.WebZoneBW || {};
  window.WebZoneBW.StandardLens = {
    catalog: STANDARD_LENS_CATALOG,
    get: getLens,
    getByFilter: getLensByFilter,
    list: listLenses,
    listByPackage: listLensesByPackage,
    packages: listPackages,
    validate: validateCatalog,
    register: registerStandardLensFilters
  };
}
