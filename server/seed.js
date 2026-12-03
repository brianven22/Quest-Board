import { newId, now } from './db.js';

const day = (offset) => {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
};

/**
 * Creates the shared sample group ONLY if none exists. Never updates or deletes
 * anything, so visitor-created content in the sample group is preserved forever.
 * @returns {boolean} true if the sample group was created on this call
 */
export function ensureSampleGroup(db) {
  return db.tx(() => {
    if (db.get('SELECT id FROM groups WHERE is_sample = 1 LIMIT 1')) return false;

    const t = now();
    const gid = newId();
    db.run('INSERT INTO groups (id, name, trip_year, invite_code, is_sample, created_at) VALUES (?,?,?,?,1,?)',
      gid, 'The Bramblewood Wanderers (sample)', Number(day(0).slice(0, 4)) + 1, 'SAMPLE01', t);

    // Fictional demo members. They have no browser token, so nobody can act as them.
    const m = {};
    for (const [key, name, role] of [['wren', 'Wren Ashby', 'organizer'], ['tobin', 'Tobin Marsh', 'member'], ['ila', 'Ila Quill', 'member'], ['bram', 'Bram Fennick', 'member']]) {
      m[key] = newId();
      db.run('INSERT INTO members (id, group_id, display_name, token_hash, role, joined_at) VALUES (?,?,?,NULL,?,?)', m[key], gid, name, role, t);
    }

    const round = (title, description, type, limit, author, deadline = null) => {
      const id = newId();
      db.run(`INSERT INTO rounds (id, group_id, title, description, pitch_type, limit_mode, status, deadline, author_id, created_at, updated_at)
        VALUES (?,?,?,?,?,?, 'open', ?,?,?,?)`, id, gid, title, description, type, limit, deadline, author, t, t);
      return id;
    };
    const pitch = (roundId, author, title, body, details) => {
      const id = newId();
      db.run(`INSERT INTO pitches (id, round_id, author_id, status, title, body, details_json, created_at, updated_at)
        VALUES (?,?,?, 'published', ?,?,?,?,?)`, id, roundId, author, title, body, JSON.stringify(details), t, t);
      return id;
    };
    const ballot = (roundId, member, ranking) => db.run('INSERT INTO ballots (round_id, member_id, rankings_json, updated_at) VALUES (?,?,?,?)', roundId, member, JSON.stringify(ranking), t);
    const quest = (kind, title, location, details, author) => {
      const id = newId();
      db.run(`INSERT INTO quests (id, group_id, kind, title, location, details, author_id, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?)`, id, gid, kind, title, location, details, author, t, t);
      return id;
    };
    const dateOpt = (questId, start, end = start) => {
      const id = newId();
      db.run('INSERT INTO date_options (id, quest_id, start_date, end_date) VALUES (?,?,?,?)', id, questId, start, end);
      return id;
    };
    const activity = (member, summary) => db.run('INSERT INTO activity (group_id, member_id, summary, created_at) VALUES (?,?,?,?)', gid, member, summary, t);

    // --- Trip round: one pitch each ---
    const trip = round('Next summer\'s big trip', 'One pitch each, fully worked out. Rank them all; Wren will make the final call once everyone has voted.', 'trip', 'one_each', m.wren, day(45));
    const ski = pitch(trip, m.tobin, 'Powder week at Frostfern Ridge', 'A week in a big shared cabin in the (fictional) Frostfern Ridge ski village. Small town, deep snow, hot springs to end the trip.', {
      destination: 'Frostfern Ridge (fictional ski village)', startDate: day(70), endDate: day(76), nights: 6,
      activities: ['Four ski or snowboard days', 'Snowshoe night walk', 'Hot springs on the last day'],
      housing: 'Six-bed cabin about ten minutes from the lifts, with a kitchen for group dinners.', housingUrl: '',
      gettingThere: 'Fly into the nearest regional airport, rent two cars, and drive about two hours.',
      itinerary: [{ label: 'Day 1', plan: 'Arrive, groceries, settle in' }, { label: 'Days 2–5', plan: 'Ski days, dinners at the cabin' }, { label: 'Day 6', plan: 'Hot springs and packing' }],
      costs: [{ label: 'Cabin', amount: 450, currency: 'USD', basis: 'per_person' }, { label: 'Lift pass (4 days)', amount: 380, currency: 'USD', basis: 'per_person' }, { label: 'Car rental', amount: 520, currency: 'USD', basis: 'total' }],
      links: [], notes: 'Prices are rough guesses for planning only.',
    });
    const coast = pitch(trip, m.ila, 'Saltmarsh coast road trip', 'Five days driving the (fictional) Saltmarsh coast, camping two nights and staying in a beach cottage for the rest.', {
      destination: 'Saltmarsh Coast (fictional)', startDate: null, endDate: null, nights: 5,
      activities: ['Tide-pool walks', 'Lighthouse tour', 'Seafood shack crawl'],
      housing: 'Two nights camping, three nights in a beach cottage.', housingUrl: '', gettingThere: 'Drive from home in two cars.',
      itinerary: [], costs: [{ label: 'Cottage', amount: 210, currency: 'USD', basis: 'per_person' }], links: [], notes: '',
    });
    const city = pitch(trip, m.bram, 'Long weekend in Port Lumen', 'A city break in the (fictional) harbor city of Port Lumen: food markets, a museum day, and one fancy dinner.', {
      destination: 'Port Lumen (fictional)', startDate: day(110), endDate: day(113), nights: 3,
      activities: ['Night market', 'Clockwork museum', 'Harbor ferry ride'],
      housing: 'Apartment rental in the old town.', housingUrl: '', gettingThere: 'Train, about four hours.',
      itinerary: [], costs: [{ label: 'Apartment', amount: 180, currency: 'EUR', basis: 'per_person' }, { label: 'Train', amount: 90, currency: 'EUR', basis: 'per_person' }], links: [], notes: '',
    });
    ballot(trip, m.wren, [ski, city, coast]);
    ballot(trip, m.tobin, [ski, coast]);
    ballot(trip, m.ila, [coast, ski, city]);
    ballot(trip, m.bram, [city, coast]);

    // --- Outing round: unlimited pitches ---
    const outing = round('Friday night plans', 'Pitch anything for this Friday: dinner, games, a show.', 'outing', 'unlimited', m.ila);
    pitch(outing, m.ila, 'Dinner at the Copper Kettle', 'Cozy (fictional) noodle house with a big round table that fits all of us.', {
      place: 'The Copper Kettle (fictional)', address: '12 Lantern Lane', date: day(4), time: '19:00', duration: '2 hours', priceLevel: 2,
      booking: 'Book a table for 6 a few days ahead.', bringOrOrder: 'Order the hand-pulled noodles and the shared dumpling platter.',
      costs: [{ label: 'Dinner', amount: 30, currency: 'USD', basis: 'per_person' }], links: [], notes: '',
    });
    pitch(outing, m.bram, 'Trivia at the Owl & Anchor', 'Weekly (fictional) pub quiz. Teams of up to six.', {
      place: 'The Owl & Anchor (fictional)', address: '', date: day(4), time: '20:00', duration: '', priceLevel: 1,
      booking: '', bringOrOrder: 'A team name.', costs: [], links: [], notes: '',
    });

    // --- Side Quests ---
    const picnic = quest('side', 'Lantern picnic in Hollow Park', 'Hollow Park (fictional), east meadow', 'Bring a blanket and one snack to share. Lanterns provided.', m.wren);
    const picnicDate = dateOpt(picnic, day(10));
    dateOpt(picnic, day(11));
    db.run('UPDATE quests SET confirmed_option_id = ? WHERE id = ?', picnicDate, picnic);
    for (const [who, s] of [[m.wren, 'going'], [m.tobin, 'going'], [m.ila, 'maybe'], [m.bram, 'cant']]) {
      db.run('INSERT INTO rsvps (quest_id, member_id, status, updated_at) VALUES (?,?,?,?)', picnic, who, s, t);
    }
    const hike = quest('side', 'Misty Falls day hike', 'Misty Falls trailhead (fictional)', 'About 8 miles round trip. Carpool from Wren\'s place.', m.tobin);
    const h1 = dateOpt(hike, day(17));
    const h2 = dateOpt(hike, day(18));
    dateOpt(hike, day(24));
    for (const [opt, who] of [[h1, m.wren], [h1, m.tobin], [h2, m.ila], [h1, m.bram], [h2, m.bram]]) {
      db.run('INSERT INTO date_votes (option_id, member_id) VALUES (?,?)', opt, who);
    }
    quest('side', 'Board game marathon', 'Somebody\'s living room', 'Dates to be decided. Bring your favorite game.', m.bram);

    // --- Quest Log ---
    const balloon = quest('log', 'Hot-air balloon ride at sunrise', '', 'Someday. Maybe for a birthday.', m.ila);
    for (const [who, s] of [[m.ila, 'interested'], [m.wren, 'interested'], [m.bram, 'not_for_me']]) {
      db.run('INSERT INTO rsvps (quest_id, member_id, status, updated_at) VALUES (?,?,?,?)', balloon, who, s, t);
    }
    quest('log', 'Learn to make fresh pasta together', '', 'A cooking-class night or a self-taught disaster. Either works.', m.tobin);

    // --- Main Quest (the all-out trip) ---
    const mq = newId();
    db.run(`INSERT INTO quests (id, group_id, kind, is_main, title, location, details, details_json, author_id, created_at, updated_at)
      VALUES (?,?, 'side', 1, ?,?,?,?,?,?,?)`, mq, gid, 'Lighthouse Isles summer escape', 'Lighthouse Isles (fictional)',
    'A week hopping between three (fictional) islands by ferry: lighthouses, tide pools, and one very long beach dinner.',
    JSON.stringify({
      pitchType: 'trip', destination: 'Lighthouse Isles (fictional)', startDate: day(200), endDate: day(206), nights: 6,
      activities: ['Lighthouse climb at dawn', 'Kayak to the seal rocks', 'Long-table beach dinner'],
      housing: 'Two cottages on the main island, five minutes from the ferry.', housingUrl: '',
      gettingThere: 'Train to the harbor town, then a 40-minute ferry.',
      itinerary: [{ label: 'Day 1', plan: 'Ferry over, settle in' }, { label: 'Days 2–5', plan: 'Island hopping' }, { label: 'Day 6', plan: 'Beach dinner' }],
      costs: [{ label: 'Cottages', amount: 380, currency: 'USD', basis: 'per_person' }, { label: 'Ferry passes', amount: 60, currency: 'USD', basis: 'per_person' }],
      links: [], notes: 'Prices are rough guesses for planning only.',
    }), m.wren, t, t);
    dateOpt(mq, day(200), day(206));

    // --- Social ---
    for (const [who, kind] of [[m.wren, 'like'], [m.ila, 'like'], [m.bram, 'dislike']]) {
      db.run('INSERT INTO reactions (group_id, target_type, target_id, member_id, kind, created_at) VALUES (?,?,?,?,?,?)', gid, 'pitch', ski, who, kind, t);
    }
    db.run('INSERT INTO reactions (group_id, target_type, target_id, member_id, kind, created_at) VALUES (?,?,?,?,?,?)', gid, 'quest', picnic, m.tobin, 'like', t);
    db.run('INSERT INTO comments (id, group_id, target_type, target_id, member_id, body, created_at) VALUES (?,?,?,?,?,?,?)', newId(), gid, 'pitch', ski, m.ila, 'Is there a non-ski option for one of the days?', t);
    db.run('INSERT INTO comments (id, group_id, target_type, target_id, member_id, body, created_at) VALUES (?,?,?,?,?,?,?)', newId(), gid, 'pitch', ski, m.tobin, 'Yes. The snowshoe night and the hot springs day work for everyone.', t);

    // --- Expenses (records only) ---
    for (const [title, cents, cur, cat, payer, d, notes] of [
      ['Cabin deposit', 30000, 'USD', 'lodging', m.wren, day(-3), 'Refundable until two weeks before.'],
      ['Picnic lanterns', 2450, 'USD', 'supplies', m.tobin, day(-1), ''],
      ['Train tickets hold', 4000, 'EUR', 'transport', m.bram, day(-2), 'Placeholder booking for the city pitch.'],
    ]) {
      db.run(`INSERT INTO expenses (id, group_id, title, amount_cents, currency, category, payer_member_id, date, notes, created_by, created_at, updated_at)
        VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`, newId(), gid, title, cents, cur, cat, payer, d, notes, payer, t, t);
    }

    activity(m.wren, 'Wren Ashby started the group.');
    activity(m.wren, 'Wren Ashby called a Council: "Next summer\'s big trip".');
    activity(m.wren, 'Wren Ashby confirmed "Lantern picnic in Hollow Park".');
    return true;
  });
}
