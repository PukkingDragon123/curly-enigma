// (wave 22) The skill tree waits. Its book tab, the Miners' Board seal and the XP plaque stay hidden
// (State.unlocked('skills') wants the flag 'skillTree') until you've earned a bit: the Miners'
// Board's second card handed in, or a warden beaten. Then, at home, Old Star hands over his old
// skill book: a line, a page sound, the tab fades up in the book. Saves that already stamped skills
// keep the tree (migrateSkillTree).

/** Has the save earned the skill tree? */
export function skillTreeDue(st) {
  const w = st.data.way || {};
  return !!(w.done?.clayworks || Object.keys(w.wardens || {}).length);
}

/** Old saves (once per save): anything already learned keeps the tree open. */
export function migrateSkillTree(st) {
  const f = (st.data.flags ||= {});
  if (f.skills22) return;
  f.skills22 = true;
  st.dirty = true;
  if (Object.keys(st.data.skills?.nodes || {}).length) f.skillTree = true;
}

/** Open the tree now (no scene moment): the flag, and the book's tab fades up. */
export function openSkillTree(game) {
  const st = game.state;
  if (st.flag('skillTree')) return false;
  st.flag('skillTree', true);
  st.dirty = true;
  game.ui.onboard?.applyUnlocks?.(true);
  return true;
}

/**
 * At home (HomeScene): when it's due, Old Star's moment. He comes over (or turns to you), says his
 * piece, and the skill book is yours. Returns true if it played.
 */
export function maybeRevealSkills(scene, delay = 1.6) {
  const g = scene.game, st = g.state;
  if (st.flag('skillTree') || !skillTreeDue(st) || scene.skillMoment) return false;
  scene.skillMoment = true;
  scene.later(delay, () => {
    const star = scene.star;
    const line = 'Here. My old skill book. Thumbed to bits, but it\'s yours now. Spend what you\'ve learned.';
    if (star?.rig && !star.scripted && star.mode !== 'sleep') star.say(line, { mood: 'proud' });
    else scene.think?.('Old Star left his old skill book on my bed. A note: "Spend what you\'ve learned."', 5);
    scene.later(1.2, () => {
      if (!openSkillTree(g)) return;
      g.audio.play('page');
      g.ui.toast?.('Skill tree: in the book', { kind: 'good', dur: 3400 });
    });
  });
  return true;
}
