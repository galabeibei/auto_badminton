import { describe, expect, it } from 'vitest';
import { releasePartnerOf, setFixedPartner } from './partners';
import { makeTestPlayer } from './testHelpers';

const roster = () => ['a', 'b', 'c', 'd'].map((id) => makeTestPlayer({ id }));
const partnerOf = (players: ReturnType<typeof roster>, id: string) => players.find((p) => p.id === id)?.partnerId;

describe('fixed partners', () => {
  it('pairs two players both ways', () => {
    const paired = setFixedPartner(roster(), 'a', 'b');
    expect(partnerOf(paired, 'a')).toBe('b');
    expect(partnerOf(paired, 'b')).toBe('a');
  });

  it('releases whoever either of them was paired with before', () => {
    let players = setFixedPartner(roster(), 'a', 'b');
    players = setFixedPartner(players, 'c', 'd');
    players = setFixedPartner(players, 'a', 'c');

    expect(partnerOf(players, 'a')).toBe('c');
    expect(partnerOf(players, 'c')).toBe('a');
    expect(partnerOf(players, 'b')).toBeUndefined();
    expect(partnerOf(players, 'd')).toBeUndefined();
  });

  it('unpairs both sides', () => {
    const players = setFixedPartner(setFixedPartner(roster(), 'a', 'b'), 'a', null);
    expect(partnerOf(players, 'a')).toBeUndefined();
    expect(partnerOf(players, 'b')).toBeUndefined();
  });

  it('ignores pairing someone with themselves or with nobody on the roster', () => {
    const players = roster();
    expect(setFixedPartner(players, 'a', 'a')).toBe(players);
    expect(setFixedPartner(players, 'a', 'zz')).toBe(players);
  });

  it('frees the partner of a player who was removed', () => {
    const players = releasePartnerOf(setFixedPartner(roster(), 'a', 'b'), 'a');
    expect(partnerOf(players, 'b')).toBeUndefined();
  });
});
