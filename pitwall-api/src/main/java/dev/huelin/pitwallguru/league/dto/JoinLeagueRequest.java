package dev.huelin.pitwallguru.league.dto;

public record JoinLeagueRequest(
    String inviteCode  // required for PRIVATE leagues, null for PUBLIC
) {}
