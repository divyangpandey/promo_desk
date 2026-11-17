/* An original, invented two-episode demo in the Kuku screenplay format (NOT Kuku content),
   so the guide and the "try it" button work without the confidential pack. */
(function (root) {
  const B = [0, 4, 9, 13, 18, 22, 27, 31, 36, 40, 45, 50, 54, 59, 63, 68, 72, 77, 82, 88];
  // [camera description, speaker, tone, line, extra action/sound]
  const S1 = [
    ['Close-up on Marguerite\'s ink-stained hands gripping a ledger, lantern light swaying.', 'MARGUERITE', 'Furious, Shouting', 'You sold my father\'s lighthouse to the man who drowned him!'],
    ['Tobias lifts a decanter and pours wine without looking at her.', 'TOBIAS', 'Cold, Dismissive', 'Sit down, Marguerite. You are tired and you are grieving.'],
    ['Tight on Marguerite, jaw set, eyes wet.', 'MARGUERITE', 'Cold, Seething', 'Don\'t tell me what I am.'],
    ['Over-the-shoulder on Tobias, who smiles like a man holding all the cards.', 'TOBIAS', 'Smooth, Condescending', 'A signature is a signature. Your father signed it himself.'],
    ['Marguerite flips the ledger open to a shaky, trailing signature.', 'MARGUERITE', 'Shaken, Quiet', 'My father couldn\'t hold a pen by autumn.'],
    ['The study door bursts open on a gust of wind and rain.', 'INSPECTOR HALE', 'Calm, Measured', 'Then perhaps someone held it for him.', ['SOUND FX', 'Wind howls through the doorway as the lantern gutters.']],
    ['Tobias spins toward the doorway, glass trembling in his hand.', 'TOBIAS', 'Alarmed, Sharp', 'Inspector! This is a private house.'],
    ['Wide two-shot, Hale stepping between them.', 'INSPECTOR HALE', 'Firm', 'It was. Until the harbour master found a body wearing your ring.'],
    ['Extreme close-up on Tobias\'s bare hand, no ring.', 'TOBIAS', 'Panicked, Stammering', 'That ring was stolen!'],
    ['EXT. Wide shot of the cliff path, waves crashing against black rock below.', 'MARGUERITE', 'Breathless', 'He\'s lying. He\'s always lying.', null, 'EXT. CLIFF PATH - NIGHT'],
    ['Hale and Marguerite lean into the wind, lantern swinging.', 'INSPECTOR HALE', 'Quiet, Wary', 'Then help me catch him lying. Where is the trunk your father kept?'],
    ['Close-up on Marguerite, hesitating.', 'MARGUERITE', 'Hesitant', 'The cellar. But the key is gone.'],
    ['Tobias steps out of the dark behind them, a brass key dangling from two fingers.', 'TOBIAS', 'Smug, Taunting', 'Looking for this?'],
    ['Hale lunges and grabs the key, shoving Tobias against the rail.', 'INSPECTOR HALE', 'Cold, Threatening', 'Give it here.'],
    ['Insert: the key turning in a rusted lock.', 'MARGUERITE', 'Trembling', 'Open it. Please open it.', ['SOUND FX', 'Metal grinds as the lock gives way.']],
    ['Hale wrenches the heavy trunk lid open.', null, null, null, ['ACTION', 'Hale wrenches the trunk lid open and stops dead, staring inside.']],
    ['Close on Hale\'s face draining of colour.', 'INSPECTOR HALE', 'Stunned, Whispering', 'Marguerite... don\'t look.'],
    ['Marguerite edges forward and sees what is inside.', 'MARGUERITE', 'Terrified, Screaming', 'Whose coat is that?!'],
    ['Extreme close-up on Tobias, firelight in his eyes, as the score cuts to an abrupt cliffhanger sting.', 'TOBIAS', 'Cold, Menacing', 'You were never meant to find that...'],
  ];
  const B2 = [0, 5, 10, 15, 20, 26, 32, 38];
  const S2 = [
    ['Same cliff path, the trunk open between them.', 'MARGUERITE', 'Horrified', 'That coat is the one my brother wore the night he vanished.'],
    ['Hale steps in front of Tobias with a hand on his pistol.', 'INSPECTOR HALE', 'Cold, Commanding', 'Tobias Wren, you are under arrest.'],
    ['Tobias backs toward the cliff edge.', 'TOBIAS', 'Desperate', 'You have no proof I touched him!'],
    ['Marguerite pulls a folded letter from the coat pocket.', 'MARGUERITE', 'Shaking', 'Then explain why he signed this with your name.'],
    ['Tobias lunges for the letter.', 'TOBIAS', 'Snarling', 'Give me that!'],
    ['Hale tackles him to the stone.', 'INSPECTOR HALE', 'Strained', 'Marguerite, run to the lighthouse!'],
    ['Marguerite sprints up the spiral stairs, lantern light chasing her.', 'MARGUERITE', 'Panicked', 'Papa, if you can hear me, I found him.'],
  ];
  const pad = n => String(n).padStart(2, '0');
  const ts = t => { const m = Math.floor(t / 60), s = (t - 60 * m).toFixed(2).padStart(5, '0'); return `(${pad(m)}:${s})`; };
  function render(num, logline, cont, bounds, shots, head1, head2, splitIdx) {
    const out = [`EPISODE NUMBER: Episode ${num}`, `EPISODE LOGLINE: ${logline}`, `CONTINUITY NOTES: ${cont}`, '', '--- SCRIPT START ---', ''];
    let scene = 0;
    shots.forEach((sh, i) => {
      const a = bounds[i], b = bounds[i + 1];
      if (i === 0 || i === splitIdx) {
        scene++;
        const end = i === 0 ? (splitIdx ? bounds[splitIdx] : bounds[bounds.length - 1]) : bounds[bounds.length - 1];
        out.push(`SCENE ${pad(scene)}`, `Scene heading: ${scene === 1 ? head1 : head2}`, `Scene start: ${ts(a).slice(1, -1)}`, `Scene end: ${ts(end).slice(1, -1)}`, '', 'Actions and dialogue:', '');
      }
      out.push('**CAMERA:**', `Start: ${ts(a)} | End: ${ts(b)}`, sh[0], '');
      if (sh[4]) out.push(`**${sh[4][0]}:**`, `Start: ${ts(a + 0.2)} | End: ${ts(Math.min(b, a + 2.5))}`, sh[4][1], '');
      if (sh[1]) {
        const words = sh[3].split(/\s+/).length;
        const d0 = a + 0.4, d1 = Math.min(b - 0.3, d0 + Math.max(1, words * 0.38));
        out.push(`**${sh[1]} (${sh[2]}):**`, `Start: ${ts(d0)} | End: ${ts(d1)}`, `"${sh[3]}"`, '');
      }
    });
    out.push('--- SCRIPT END ---');
    return out.join('\n');
  }
  const ep1 = render(1, 'Marguerite confronts the man who took her family\'s lighthouse, and an inspector arrives with a body and a key.',
    'Series opener.', B, S1, 'INT. WREN HOUSE STUDY - NIGHT', 'EXT. CLIFF PATH - NIGHT', 9);
  const ep2 = render(2, 'The trunk\'s secret is revealed and Tobias runs.',
    'Picks up immediately from Episode 1\'s cliffhanger on the cliff path.', B2, S2, 'EXT. CLIFF PATH - NIGHT', '', 0);
  root.DEMO_EPISODES = [{ name: 'demo-episode-001.txt', text: ep1 }, { name: 'demo-episode-002.txt', text: ep2 }];
})(typeof self !== 'undefined' ? self : this);
if (typeof module !== 'undefined') module.exports = (typeof self !== 'undefined' ? self : this).DEMO_EPISODES;
