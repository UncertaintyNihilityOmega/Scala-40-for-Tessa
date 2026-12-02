'use strict';
/* Machiavelli text, added on top of the shared strings in i18n.js. */
Object.assign(DICT.en, {
  game_name: 'Machiavelli',
  tagline: 'The Italian rummy where the whole table is yours to rearrange.',
  m_cpu_d: '1–4 opponents, three levels', m_hot_d: '2–5 people on this phone',
  lvl_note_easy: 'Relaxed opponents: they lay their own melds and add cards to the end of groups, and sometimes miss plays.',
  lvl_note_normal: 'Solid opponents who rearrange nearby groups on the table to fit their cards in.',
  lvl_note_hard: 'Sharp opponents: they search the whole table for the arrangement that gets rid of the most cards, high cards first.',
  share_text: 'Come play Machiavelli with me!',
  table_empty: 'Nothing on the table yet. Lay sets and runs from your hand.',
  deck_empty: 'Deck empty',
  /* turn */
  msg_drew: 'You drew {c}.', msg_drew_first: 'You drew {c}. Now play cards, or end your turn.',
  msg_played: 'You played {n} cards.', msg_played_1: 'You played 1 card.', msg_passed: 'The deck is empty, so you pass.', msg_out: 'You played your last card!',
  err_drew: 'You already drew this turn.', err_drawfirst: 'Draw a card first.', err_empty: 'The deck is empty.',
  err_lost: 'Every card already on the table has to stay on the table.',
  err_noplay: 'Play at least one card from your hand, or draw.',
  err_group: 'This group isn’t valid: {cs}. Sets are 3–4 of a rank in different suits; runs are 3+ in a row in one suit; at most one joker per group.',
  err_open_touch: 'Until your first play, you can only lay new groups from your own hand.',
  err_open36: 'Your first play needs at least 36 points (you have {pts}).',
  err_locked: 'You can move cards already on the table after your first play.',
  err_not_yours: 'Only cards from your own hand can go back to it.',
  err_select: 'Select cards first.',
  b_done: 'Done', b_reset: 'Reset', b_draw: 'Draw', b_pass: 'Pass', b_end: 'End turn', b_tohand: 'To hand', b_hint: 'Hint',
  new_group: 'New group', grp_bad: 'not valid',
  sel_n: '{n} selected', sel_n_1: '1 selected', work_n: 'Playing {n}', work_n_1: 'Playing 1',
  hint_play: 'Suggestion: play {n} cards. Check the table, then tap Done.', hint_play_1: 'Suggestion: play 1 card. Check the table, then tap Done.',
  hint_none: 'No play found — draw a card.', hint_none_pass: 'No play found — end your turn.',
  how_short: 'Tap cards (in your hand or on the table) to select them, then tap a group or “New group” to move them there. Every group must be valid when you tap Done.',
  first_own: 'First play: own groups', first_36: 'First play: 36+ pts', first_36_n: 'First play: {pts}/36', played_ok: 'In play ✓',
  /* log */
  log_play: '{who} laid {cs}', log_play_you: 'You laid {cs}',
  log_play_re: '{who} played {cs}, rearranging the table', log_play_re_you: 'You played {cs}, rearranging the table',
  log_pass: '{who} passed (deck empty)', log_pass_you: 'You passed (deck empty)',
  log_noplay: '{who} ended the turn', log_noplay_you: 'You ended your turn',
  log_out: '{who} played their last card', log_out_you: 'You played your last card',
  log_stuck: '{who} has the fewest cards', log_stuck_you: 'You have the fewest cards',
  log_allstuck: 'Nobody can play and the deck is empty.', log_deckout: 'The deck is empty — the hand is over.',
  /* round end */
  you_out: 'You went out!', went_out: '{who} went out!', fewest_you: 'You have the fewest cards!', fewest: '{who} has the fewest cards',
  cards_left: 'Left', single_note: 'One hand: first out wins.', limit_note_m: 'The game ends when someone reaches {n} points — lowest score wins.',
  /* rules settings */
  rules_set: 'Rules', pr_classic: 'Classic', pr_bga: 'One hand', pr_matti: 'Jokers', pr_t36: 'Thirty-Six', pr_custom: 'Custom',
  pr_classic_d: '13 cards, no jokers. Play or draw. 1 point per card left; game to 50.',
  pr_bga_d: '15 cards, no jokers. One hand: first out wins; if the deck runs out, fewest cards wins.',
  pr_matti_d: '13 cards plus 2 jokers (“matti”), one per group. Cards left score their value; game to 100.',
  pr_t36_d: '13 cards. Your first play must be your own melds worth 36+ points; then the table is open. Game to 100.',
  pr_custom_d: 'Your own mix of the options below.',
  more_rules: 'Change the rules',
  r_deal: 'Cards each', r_jokers: 'Jokers', r_none: 'None', r_opening: 'First play', op_free: 'Anything', op_own: 'Own melds', op_36: '36 points',
  r_turn: 'Each turn', turn_either: 'Play or draw', turn_draw: 'Draw, then play', r_scoring: 'Scoring', sc_single: 'One hand', sc_cards: '1 / card', sc_values: 'Card values',
  r_limit: 'Game ends at', r_deckout: 'Deck runs out', do_pass: 'Keep playing', do_end: 'Hand ends',
  st_best: 'Most cards in one turn', badge_out: 'out first', badge_few: 'fewest cards', room_full: 'Only the first 5 play.', play_again: 'Play again',
  rules_html: `<h2>How to play Machiavelli</h2>
<p>Two 52-card packs (jokers only in some variants). Everyone gets 13 cards (12 or 15 in some rules). Be the first to play every card in your hand.</p>
<h3>Your turn</h3><ul><li><b>Play</b> one or more cards from your hand onto the table, <b>or draw</b> one card from the deck. Not both. (In the “Draw, then play” variant you always draw first, then may play.)</li><li>When you finish, everything on the table must be valid groups.</li></ul>
<h3>Groups</h3><ul><li><b>Set</b>: 3–4 cards of the same rank, all different suits.</li><li><b>Run</b>: 3 or more cards in a row in one suit. Ace is low (A‑2‑3) or high (Q‑K‑A), never K‑A‑2.</li><li><b>Joker</b> (variants only): stands for any card, at most one per group.</li></ul>
<h3>The table belongs to everyone</h3><p>This is what makes Machiavelli special: you may <b>rearrange any groups on the table</b>: split a run, take a card from a set of four, move cards between groups, so that your cards fit in. Cards on the table can never go back into a hand.</p>
<p>Here: tap cards in your hand <i>or on the table</i> to select them, then tap a group (or <b>New group</b>) to move them there. Invalid groups are outlined in red. <b>Reset</b> puts everything back as it was. Tap <b>Done</b> when the table is valid.</p>
<h3>Variants you can choose</h3><ul><li><b>Cards each</b>: 13 (Pagat), 15 (Board Game Arena), 12 (Wikipedia).</li><li><b>Jokers</b>: none (classic), 2 “matti” or 4.</li><li><b>First play</b>: free; your own melds only; or your own melds worth 36+ points (“Thirty-Six”: ace 1, faces 10). Until then you can’t touch the table.</li><li><b>Each turn</b>: play <i>or</i> draw (classic); or draw first, then play.</li><li><b>Scoring</b>: one hand, first out wins; 1 point per card left; or card values (joker 25, faces 10, ace 1). Lowest total wins when someone reaches the limit.</li><li><b>Deck runs out</b>: keep playing and pass when you can’t play (the hand ends when nobody can), or the hand ends at once. Either way the fewest cards wins.</li></ul>
<p class="note">Sources: pagat.com (Manipulation Rummy), Wikipedia, Board Game Arena’s Machiavelli guide. In table play, an incomplete rearrangement costs a 3-card penalty; here the game simply won’t let you finish with an invalid table.</p>`
});
Object.assign(DICT.it, {
  game_name: 'Machiavelli',
  tagline: 'Il ramino italiano in cui tutto il tavolo è tuo da riordinare.',
  m_cpu_d: '1–4 avversari, tre livelli', m_hot_d: '2–5 persone su questo telefono',
  lvl_note_easy: 'Avversari rilassati: calano le loro combinazioni e attaccano carte in fondo ai gruppi, e a volte si perdono qualcosa.',
  lvl_note_normal: 'Avversari solidi che riordinano i gruppi vicini sul tavolo per sistemare le loro carte.',
  lvl_note_hard: 'Avversari furbi: cercano in tutto il tavolo la disposizione che libera più carte, prima quelle alte.',
  share_text: 'Vieni a giocare a Machiavelli con me!',
  table_empty: 'Il tavolo è vuoto. Cala tris e scale dalla tua mano.',
  deck_empty: 'Mazzo finito',
  msg_drew: 'Hai pescato {c}.', msg_drew_first: 'Hai pescato {c}. Ora gioca le carte o termina il turno.',
  msg_played: 'Hai giocato {n} carte.', msg_played_1: 'Hai giocato 1 carta.', msg_passed: 'Il mazzo è finito: passi.', msg_out: 'Hai giocato l’ultima carta!',
  err_drew: 'Hai già pescato in questo turno.', err_drawfirst: 'Prima pesca una carta.', err_empty: 'Il mazzo è finito.',
  err_lost: 'Le carte già sul tavolo devono restare sul tavolo.',
  err_noplay: 'Gioca almeno una carta dalla mano, oppure pesca.',
  err_group: 'Questo gruppo non è valido: {cs}. Tris: 3–4 dello stesso valore e semi diversi; scale: 3+ in fila dello stesso seme; al massimo un jolly per gruppo.',
  err_open_touch: 'Fino alla tua prima giocata puoi solo calare gruppi nuovi dalla tua mano.',
  err_open36: 'La prima giocata deve valere almeno 36 punti (ne hai {pts}).',
  err_locked: 'Potrai spostare le carte del tavolo dopo la tua prima giocata.',
  err_not_yours: 'Solo le carte della tua mano possono tornarci.',
  err_select: 'Prima seleziona delle carte.',
  b_done: 'Fatto', b_reset: 'Ripristina', b_draw: 'Pesca', b_pass: 'Passa', b_end: 'Fine turno', b_tohand: 'In mano', b_hint: 'Aiuto',
  new_group: 'Nuovo gruppo', grp_bad: 'non valido',
  sel_n: '{n} selezionate', sel_n_1: '1 selezionata', work_n: 'Giochi {n}', work_n_1: 'Giochi 1',
  hint_play: 'Consiglio: gioca {n} carte. Controlla il tavolo e tocca Fatto.', hint_play_1: 'Consiglio: gioca 1 carta. Controlla il tavolo e tocca Fatto.',
  hint_none: 'Nessuna giocata possibile: pesca una carta.', hint_none_pass: 'Nessuna giocata possibile: termina il turno.',
  how_short: 'Tocca le carte (in mano o sul tavolo) per selezionarle, poi tocca un gruppo o “Nuovo gruppo” per spostarle. Quando tocchi Fatto ogni gruppo deve essere valido.',
  first_own: 'Prima giocata: solo tue', first_36: 'Prima giocata: 36+ punti', first_36_n: 'Prima giocata: {pts}/36', played_ok: 'In gioco ✓',
  log_play: '{who} ha calato {cs}', log_play_you: 'Hai calato {cs}',
  log_play_re: '{who} ha giocato {cs} riordinando il tavolo', log_play_re_you: 'Hai giocato {cs} riordinando il tavolo',
  log_pass: '{who} passa (mazzo finito)', log_pass_you: 'Passi (mazzo finito)',
  log_noplay: '{who} ha terminato il turno', log_noplay_you: 'Hai terminato il turno',
  log_out: '{who} ha giocato l’ultima carta', log_out_you: 'Hai giocato l’ultima carta',
  log_stuck: '{who} ha meno carte', log_stuck_you: 'Hai meno carte di tutti',
  log_allstuck: 'Nessuno può giocare e il mazzo è finito.', log_deckout: 'Il mazzo è finito: la mano è chiusa.',
  you_out: 'Sei uscito!', went_out: '{who} è uscito!', fewest_you: 'Hai meno carte di tutti!', fewest: '{who} ha meno carte',
  cards_left: 'Rimaste', single_note: 'Una mano: vince chi esce per primo.', limit_note_m: 'La partita finisce quando qualcuno arriva a {n} punti: vince chi ne ha meno.',
  rules_set: 'Regole', pr_classic: 'Classico', pr_bga: 'Una mano', pr_matti: 'Con jolly', pr_t36: 'Trentasei', pr_custom: 'Mie',
  pr_classic_d: '13 carte, senza jolly. Giochi o peschi. 1 punto per carta rimasta; partita a 50.',
  pr_bga_d: '15 carte, senza jolly. Una mano: vince chi esce per primo; se il mazzo finisce, vince chi ha meno carte.',
  pr_matti_d: '13 carte più 2 jolly (“matti”), uno per gruppo. Le carte rimaste valgono il loro valore; partita a 100.',
  pr_t36_d: '13 carte. La prima giocata deve essere di combinazioni tue da almeno 36 punti; poi il tavolo è aperto. Partita a 100.',
  pr_custom_d: 'Il tuo mix delle opzioni qui sotto.',
  more_rules: 'Cambia le regole',
  r_deal: 'Carte a testa', r_jokers: 'Jolly', r_none: 'Nessuno', r_opening: 'Prima giocata', op_free: 'Libera', op_own: 'Solo tue', op_36: '36 punti',
  r_turn: 'A ogni turno', turn_either: 'Gioca o pesca', turn_draw: 'Pesca, poi gioca', r_scoring: 'Punteggio', sc_single: 'Una mano', sc_cards: '1 / carta', sc_values: 'Valore carte',
  r_limit: 'Partita a', r_deckout: 'Mazzo finito', do_pass: 'Si continua', do_end: 'Mano chiusa',
  st_best: 'Più carte in un turno', badge_out: 'uscito', badge_few: 'meno carte', room_full: 'Giocano solo i primi 5.', play_again: 'Rigioca',
  rules_html: `<h2>Come si gioca a Machiavelli</h2>
<p>Due mazzi da 52 carte (i jolly solo in alcune varianti). Ognuno riceve 13 carte (12 o 15 in certe regole). Vince chi gioca per primo tutte le sue carte.</p>
<h3>Il tuo turno</h3><ul><li><b>Gioca</b> una o più carte dalla mano sul tavolo, <b>oppure pesca</b> una carta. Non entrambe. (Nella variante “Pesca, poi gioca” peschi sempre prima e poi puoi giocare.)</li><li>Alla fine sul tavolo devono esserci solo gruppi validi.</li></ul>
<h3>Gruppi</h3><ul><li><b>Tris/Poker</b>: 3–4 carte dello stesso valore, tutte di semi diversi.</li><li><b>Scala</b>: 3 o più carte in fila dello stesso seme. L’asso va basso (A‑2‑3) o alto (D‑R‑A), mai R‑A‑2.</li><li><b>Jolly</b> (solo varianti): sostituisce qualsiasi carta, al massimo uno per gruppo.</li></ul>
<h3>Il tavolo è di tutti</h3><p>È questo che rende speciale Machiavelli: puoi <b>riordinare qualsiasi gruppo sul tavolo</b> (spezzare una scala, prendere una carta da un poker, spostare carte tra gruppi) per far entrare le tue carte. Le carte del tavolo non tornano mai in mano.</p>
<p>Qui: tocca le carte in mano <i>o sul tavolo</i> per selezionarle, poi tocca un gruppo (o <b>Nuovo gruppo</b>) per spostarle. I gruppi non validi sono bordati di rosso. <b>Ripristina</b> rimette tutto com’era. Tocca <b>Fatto</b> quando il tavolo è valido.</p>
<h3>Varianti a scelta</h3><ul><li><b>Carte a testa</b>: 13 (Pagat), 15 (Board Game Arena), 12 (Wikipedia).</li><li><b>Jolly</b>: nessuno (classico), 2 “matti” o 4.</li><li><b>Prima giocata</b>: libera; solo combinazioni tue; oppure combinazioni tue da almeno 36 punti (“Trentasei”: asso 1, figure 10). Fino ad allora non puoi toccare il tavolo.</li><li><b>A ogni turno</b>: giochi <i>o</i> peschi (classico); oppure peschi prima e poi giochi.</li><li><b>Punteggio</b>: una mano, vince chi esce; 1 punto per carta rimasta; oppure valore delle carte (jolly 25, figure 10, asso 1). Quando qualcuno raggiunge il limite vince chi ha meno punti.</li><li><b>Mazzo finito</b>: si continua e chi non può giocare passa (la mano finisce quando nessuno può più giocare), oppure la mano finisce subito. In entrambi i casi vince chi ha meno carte.</li></ul>
<p class="note">Fonti: pagat.com (Manipulation Rummy), Wikipedia, guida di Board Game Arena. Al tavolo vero, un riordino lasciato a metà costa 3 carte di penalità; qui il gioco semplicemente non ti lascia finire con un tavolo non valido.</p>`
});
