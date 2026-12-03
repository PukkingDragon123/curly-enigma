// First-person smithing tools for the view model: a cross-peen hammer and a pair of flat-bit
// tongs (reins plus two jaws that open on the rivet). Hi-res voxels (1 unit = VMV meters), cached.
//
// Frames follow parts.js: the gripped point is the origin and the held handle (or the reins)
// runs along +Y through the fist; the hammer's striking face looks toward -Z (the way the paw's
// knuckles point), the cross peen toward +Z. The tongs' jaws open along ±X around the rivet.
// (wave 22: remade fine, at twice the voxel density: ./fineTools.js)
export { HAMMER_HEAD, HAMMER_FACE, TONGS_RIVET, TONGS_JAW, hammerGeo, tongsGeo } from './fineTools.js';
