package dev.huelin.pitwallguru.league.service;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.auth.api.UserSummary;
import dev.huelin.pitwallguru.league.api.LeagueDirectory;
import dev.huelin.pitwallguru.league.api.LeagueMemberJoinedEvent;
import dev.huelin.pitwallguru.league.api.LeagueMemberRemovedEvent;
import dev.huelin.pitwallguru.league.api.LeagueMemberSnapshot;
import dev.huelin.pitwallguru.league.api.LeagueScoringConfig;
import dev.huelin.pitwallguru.scoring.api.ScoringDirectory;
import dev.huelin.pitwallguru.league.dto.*;
import dev.huelin.pitwallguru.league.model.League;
import dev.huelin.pitwallguru.league.model.LeagueMember;
import dev.huelin.pitwallguru.league.model.RuleSet;
import dev.huelin.pitwallguru.league.model.ScoringConfig;
import dev.huelin.pitwallguru.league.repository.LeagueMemberRepository;
import dev.huelin.pitwallguru.league.repository.LeagueRepository;
import dev.huelin.pitwallguru.league.repository.ScoringConfigRepository;
import dev.huelin.pitwallguru.names.NameFilter;
import dev.huelin.pitwallguru.names.NeutralNames;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.ApplicationEventPublisher;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.security.SecureRandom;
import java.time.Instant;
import java.util.List;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.Map;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.UUID;

@Service
public class LeagueService implements LeagueDirectory {

    private final LeagueRepository leagueRepository;
    private final LeagueMemberRepository memberRepository;
    private final ScoringConfigRepository configRepository;
    private final ScoringDirectory scoring;
    private final AuthDirectory auth;
    private final ApplicationEventPublisher events;
    /**
     * Leagues created before this show the "Founding league" badge (#211): the
     * Friday before the 2027 opener's qualifying. Field-injected so the domain's
     * unit tests keep their constructor.
     */
    @Value("${pitwall.founding-cutoff:2027-03-12T00:00:00Z}")
    private Instant foundingCutoff = Instant.parse("2027-03-12T00:00:00Z");

    /** The app's clock (the sim moves it), for a new league's first season (#298) and when members join (#412). Field-injected like foundingCutoff. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private java.time.Clock clock = java.time.Clock.systemUTC();

    public LeagueService(LeagueRepository leagueRepository,
                         LeagueMemberRepository memberRepository,
                         ScoringConfigRepository configRepository,
                         ScoringDirectory scoring,
                         AuthDirectory auth,
                         ApplicationEventPublisher events) {
        this.events = events;
        this.leagueRepository = leagueRepository;
        this.memberRepository = memberRepository;
        this.configRepository = configRepository;
        this.scoring = scoring;
        this.auth = auth;
    }

    @Transactional
    public LeagueResponse createLeague(UUID adminUserId, CreateLeagueRequest req) {
        NameFilter.check(req.name());
        if (leagueRepository.findByName(req.name()).isPresent()) {
            throw new IllegalStateException("League name already taken");
        }
        String visibility = req.visibility() != null ? req.visibility().toUpperCase() : "PUBLIC";
        if (!visibility.equals("PUBLIC") && !visibility.equals("PRIVATE")) {
            throw new IllegalArgumentException("visibility must be PUBLIC or PRIVATE");
        }
        RuleSet ruleSet = req.rules() != null && !req.rules().isBlank() ? RuleSet.parse(req.rules()) : null;

        League league = new League();
        league.setName(req.name());
        league.setVisibility(visibility);
        league.setAdminUserId(adminUserId);

        if ("PRIVATE".equals(visibility)) {
            league.setInviteCode(generateInviteCode());
        }

        League saved = leagueRepository.save(league);

        // Creator is first member
        LeagueMember member = new LeagueMember();
        member.setLeagueId(saved.getId());
        member.setUserId(adminUserId);
        member.setJoinedAt(clock.instant());
        memberRepository.save(member);

        // Default scoring config
        ScoringConfig config = new ScoringConfig();
        config.setLeagueId(saved.getId());
        config.setEffectiveFromSeason(java.time.Year.now(clock).getValue());
        if (ruleSet != null) {
            ruleSet.applyTo(config);
        } else if (req.predictionDepth() != null) {
            config.setPredictionDepth(req.predictionDepth());
        }
        if (ruleSet == null && Boolean.FALSE.equals(req.bonusBets())) {
            config.setActiveBets(
                "{\"fastestLap\":false,\"dnfDsqDns\":false,\"scDeployed\":false,\"scCount\":false}");
        }
        configRepository.save(config);

        // Like anyone who joins: in the league's table at once (#379).
        events.publishEvent(new LeagueMemberJoinedEvent(saved.getId(), adminUserId, 0));

        return toResponse(saved, adminUserId, 1L);
    }

    @Transactional
    public LeagueResponse joinLeague(UUID userId, UUID leagueId, JoinLeagueRequest req) {
        League league = leagueRepository.findById(leagueId)
            .orElseThrow(() -> new NoSuchElementException("League not found"));

        if (memberRepository.findByLeagueIdAndUserId(leagueId, userId).isPresent()) {
            throw new IllegalStateException("Already a member of this league");
        }

        if ("PRIVATE".equals(league.getVisibility())) {
            if (req == null || req.inviteCode() == null || !req.inviteCode().equals(league.getInviteCode())) {
                throw new IllegalArgumentException("Invalid invite code");
            }
        }

        int catchUpPoints = scoring.getLeagueAveragePoints(leagueId);

        LeagueMember member = new LeagueMember();
        member.setLeagueId(leagueId);
        member.setUserId(userId);
        member.setCatchUpPoints(catchUpPoints);
        member.setJoinedAt(clock.instant());
        memberRepository.save(member);
        events.publishEvent(new LeagueMemberJoinedEvent(leagueId, userId, catchUpPoints));

        long count = memberRepository.countByLeagueId(leagueId);
        return toResponse(league, userId, count);
    }

    /**
     * Join whichever league owns an invite code.
     *
     * Both clients only ever have a code — the user is handed "PUNDITS42", not a
     * UUID — but the only join endpoint required the league id. The web app
     * passed the code as the id and the mobile app POSTed to a path that did not
     * exist, so joining a private league by code worked in neither.
     */
    @Transactional
    public LeagueResponse joinByInviteCode(UUID userId, String inviteCode) {
        if (inviteCode == null || inviteCode.isBlank()) {
            throw new IllegalArgumentException("Invite code is required");
        }
        // Generated codes are upper-case; accept any casing the user types.
        String code = inviteCode.trim().toUpperCase();
        League league = leagueRepository.findByInviteCode(code)
            .orElseThrow(() -> new NoSuchElementException("No league found for that invite code"));
        return joinLeague(userId, league.getId(), new JoinLeagueRequest(code));
    }

    /**
     * Preview for an invite link: a private league's invite code, or a public
     * league's id. A public league is never found by a guessed code, and a
     * private league never by its id, so the preview leaks nothing a join wouldn't.
     */
    public InvitePreviewResponse previewInvite(String key) {
        League league = null;
        try {
            UUID id = UUID.fromString(key);
            league = leagueRepository.findById(id)
                .filter(l -> "PUBLIC".equals(l.getVisibility()))
                .orElse(null);
        } catch (IllegalArgumentException notAnId) {
            if (key != null && !key.isBlank()) {
                league = leagueRepository.findByInviteCode(key.trim().toUpperCase()).orElse(null);
            }
        }
        if (league == null) {
            throw new NoSuchElementException("Invite not found");
        }
        return new InvitePreviewResponse(
            league.getId(), league.getName(), league.getVisibility(),
            memberRepository.countByLeagueId(league.getId()));
    }

    public List<LeagueResponse> listPublicLeagues() {
        return leagueRepository.findByVisibility("PUBLIC").stream()
            .sorted(java.util.Comparator.comparing(League::isGlobal).reversed())
            .map(l -> toResponse(l, null, memberRepository.countByLeagueId(l.getId())))
            .toList();
    }

    /**
     * Leagues the caller belongs to.
     *
     * The web app has always had a "My Leagues" tab, but the only list endpoint
     * returns PUBLIC leagues, so it showed the browse list in both tabs — a user's
     * own private leagues never appeared anywhere.
     */
    public List<LeagueResponse> listMyLeagues(UUID userId) {
        List<UUID> leagueIds = memberRepository.findByUserId(userId).stream()
            .map(LeagueMember::getLeagueId)
            .toList();
        if (leagueIds.isEmpty()) return List.of();
        return leagueRepository.findAllById(leagueIds).stream()
            .sorted(java.util.Comparator.comparing(League::isGlobal).reversed())
            .map(l -> toResponse(l, true, memberRepository.countByLeagueId(l.getId())))
            .toList();
    }

    public LeagueResponse getLeague(UUID leagueId, UUID requesterId) {
        League league = leagueRepository.findById(leagueId)
            .orElseThrow(() -> new NoSuchElementException("League not found"));
        if (!visibleTo(league, requesterId)) {
            throw new SecurityException("Only members can view a private league");
        }
        long count = memberRepository.countByLeagueId(leagueId);
        return toResponse(league, requesterId, count);
    }

    /** GET /leagues/{id}/config: members only for a private league (#196). */
    public ScoringConfigResponse getConfig(UUID leagueId, UUID requesterId) {
        League league = leagueRepository.findById(leagueId)
            .orElseThrow(() -> new NoSuchElementException("League not found"));
        if (!visibleTo(league, requesterId)) {
            throw new SecurityException("Only members can view a private league's settings");
        }
        return getConfig(leagueId);
    }

    @Override
    @Transactional(readOnly = true)
    public boolean canView(UUID leagueId, UUID userId) {
        return leagueRepository.findById(leagueId).map(l -> visibleTo(l, userId)).orElse(false);
    }

    /** Public league, or the user is its admin or a member. */
    private boolean visibleTo(League league, UUID userId) {
        return "PUBLIC".equals(league.getVisibility())
            || league.getAdminUserId().equals(userId)
            || memberRepository.findByLeagueIdAndUserId(league.getId(), userId).isPresent();
    }

    public ScoringConfigResponse getConfig(UUID leagueId) {
        leagueRepository.findById(leagueId)
            .orElseThrow(() -> new NoSuchElementException("League not found"));
        ScoringConfig config = configRepository
            .findTopByLeagueIdOrderByEffectiveFromSeasonDescEffectiveFromRaceDesc(leagueId)
            .orElseThrow(() -> new NoSuchElementException("No scoring config found"));
        return toConfigResponse(config);
    }

    @Transactional
    public ScoringConfigResponse updateConfig(UUID leagueId, UUID adminUserId, UpdateScoringConfigRequest req,
                                              int season, int nextRaceNumber) {
        League league = leagueRepository.findById(leagueId)
            .orElseThrow(() -> new NoSuchElementException("League not found"));
        if (!league.getAdminUserId().equals(adminUserId)) {
            throw new SecurityException("Only the league admin can update scoring config");
        }

        if (nextRaceNumber < 1) {
            throw new IllegalArgumentException("nextRace must be 1 or more");
        }
        // Copy current config as baseline
        ScoringConfig current = configRepository
            .findTopByLeagueIdOrderByEffectiveFromSeasonDescEffectiveFromRaceDesc(leagueId)
            .orElse(new ScoringConfig());

        // A second edit before the same race replaces the first: one version per
        // (league, season, race), which the table's unique key requires anyway.
        ScoringConfig config = configRepository
            .findByLeagueIdAndEffectiveFromSeasonAndEffectiveFromRace(leagueId, season, nextRaceNumber)
            .orElseGet(ScoringConfig::new);
        config.setLeagueId(leagueId);
        config.setEffectiveFromSeason(season);
        config.setEffectiveFromRace(nextRaceNumber);

        config.setPredictionDepth(req.predictionDepth() != null ? req.predictionDepth() : current.getPredictionDepth());
        config.setExactPositionPoints(req.exactPositionPoints() != null ? req.exactPositionPoints() : current.getExactPositionPoints());
        config.setOffsetTiers(req.offsetTiers() != null ? RulesJson.offsetTiers(req.offsetTiers()) : current.getOffsetTiers());
        config.setInRangePoints(req.inRangePoints() != null ? req.inRangePoints() : current.getInRangePoints());
        config.setBetMultiplier(req.betMultiplier() != null ? req.betMultiplier() : current.getBetMultiplier());
        config.setActiveBets(req.activeBets() != null ? RulesJson.activeBets(req.activeBets()) : current.getActiveBets());
        config.setSprintScoringEnabled(req.sprintScoringEnabled() != null ? req.sprintScoringEnabled() : current.isSprintScoringEnabled());
        config.setMaxStakePerBet(req.maxStakePerBet());
        config.setSeasonPicksEnabled(req.seasonPicksEnabled() != null ? req.seasonPicksEnabled() : current.isSeasonPicksEnabled());
        config.setSeasonPickPoints(req.seasonPickPoints() != null ? req.seasonPickPoints() : current.getSeasonPickPoints());

        ScoringConfig saved = configRepository.save(config);
        return toConfigResponse(saved);
    }

    @Transactional
    public void removeMember(UUID leagueId, UUID adminUserId, UUID targetUserId) {
        League league = leagueRepository.findById(leagueId)
            .orElseThrow(() -> new NoSuchElementException("League not found"));
        if (!league.getAdminUserId().equals(adminUserId)) {
            throw new SecurityException("Only the league admin can remove members");
        }
        if (targetUserId.equals(adminUserId)) {
            throw new IllegalArgumentException("Admin cannot remove themselves — transfer admin first");
        }
        LeagueMember member = memberRepository.findByLeagueIdAndUserId(leagueId, targetUserId)
            .orElseThrow(() -> new NoSuchElementException("Member not found"));
        memberRepository.delete(member);
        events.publishEvent(new LeagueMemberRemovedEvent(leagueId, targetUserId));
    }

    /**
     * The caller leaves a league. The admin must hand admin over first (409),
     * unless they are the last member: then the league is deleted with them.
     */
    @Transactional
    public void leaveLeague(UUID leagueId, UUID userId) {
        League league = leagueRepository.findById(leagueId)
            .orElseThrow(() -> new NoSuchElementException("League not found"));
        if (league.isGlobal()) {
            // Leaving would drop the player's scores and a rejoin would reset them
            // to the league average; the startup backfill would also add them back.
            throw new IllegalStateException("Everyone plays in the global league; it can't be left");
        }
        LeagueMember member = memberRepository.findByLeagueIdAndUserId(leagueId, userId)
            .orElseThrow(() -> new NoSuchElementException("Not a member of this league"));
        if (league.getAdminUserId().equals(userId)) {
            if (memberRepository.countByLeagueId(leagueId) > 1) {
                throw new IllegalStateException("Transfer admin to another member before leaving");
            }
            leagueRepository.delete(league); // DB cascade removes members and configs
            events.publishEvent(new LeagueMemberRemovedEvent(leagueId, userId));
            return;
        }
        memberRepository.delete(member);
        events.publishEvent(new LeagueMemberRemovedEvent(leagueId, userId));
    }

    @Transactional
    public LeagueResponse transferAdmin(UUID leagueId, UUID currentAdminId, UUID newAdminId) {
        League league = leagueRepository.findById(leagueId)
            .orElseThrow(() -> new NoSuchElementException("League not found"));
        if (!league.getAdminUserId().equals(currentAdminId)) {
            throw new SecurityException("Only the current admin can transfer admin rights");
        }
        memberRepository.findByLeagueIdAndUserId(leagueId, newAdminId)
            .orElseThrow(() -> new NoSuchElementException("Target user is not a member of this league"));
        league.setAdminUserId(newAdminId);
        leagueRepository.save(league);
        long count = memberRepository.countByLeagueId(leagueId);
        return toResponse(league, currentAdminId, count);
    }

    private LeagueResponse toResponse(League league, UUID requesterId, long memberCount) {
        // Any member may share the invite (#179); outsiders never see the code.
        boolean member = requesterId != null && (requesterId.equals(league.getAdminUserId())
            || memberRepository.findByLeagueIdAndUserId(league.getId(), requesterId).isPresent());
        return toResponse(league, member, memberCount);
    }

    private LeagueResponse toResponse(League league, boolean requesterIsMember, long memberCount) {
        String inviteCode = requesterIsMember ? league.getInviteCode() : null;
        return new LeagueResponse(
            league.getId(),
            league.getName(),
            league.getVisibility(),
            inviteCode,
            league.getAdminUserId(),
            memberCount,
            !league.isGlobal() && league.getCreatedAt() != null && league.getCreatedAt().isBefore(foundingCutoff),
            league.isGlobal()
        );
    }

    private ScoringConfigResponse toConfigResponse(ScoringConfig c) {
        return new ScoringConfigResponse(
            c.getId(),
            c.getEffectiveFromSeason(),
            c.getEffectiveFromRace(),
            c.getPredictionDepth(),
            c.getExactPositionPoints(),
            c.getOffsetTiers(),
            c.getInRangePoints(),
            c.getBetMultiplier(),
            c.getActiveBets(),
            c.isSprintScoringEnabled(),
            c.getMaxStakePerBet(),
            c.isSeasonPicksEnabled(),
            c.getSeasonPickPoints()
        );
    }

    /**
     * Alphabet for invite codes: upper-case letters and digits with the
     * easily-confused glyphs removed (no I, O, 0 or 1), since these get read aloud
     * and retyped. 32 symbols, so each character carries exactly 5 bits.
     */
    private static final char[] INVITE_CODE_ALPHABET =
        "ABCDEFGHJKLMNPQRSTUVWXYZ23456789".toCharArray();

    /** 10 chars x 5 bits = 50 bits, and exactly the width of the invite_code column. */
    private static final int INVITE_CODE_LENGTH = 10;

    private static final SecureRandom INVITE_CODE_RANDOM = new SecureRandom();

    /**
     * An invite code no other league holds.
     *
     * The previous version took the first 8 hex characters of a UUID — 32 bits, and
     * only 16 symbols per character. POST /leagues/join resolves a league from its
     * code alone, so the code is the whole secret guarding a private league, and
     * /leagues/** has no rate limiter. 50 bits puts guessing out of reach.
     *
     * The retry exists so a collision cannot silently hand two leagues the same
     * code, which would make a join land in whichever one the query returned first.
     * At 50 bits it should never iterate; the UNIQUE constraint added in V12 is the
     * backstop if it somehow does.
     */
    private String generateInviteCode() {
        for (int attempt = 0; attempt < 5; attempt++) {
            String code = randomInviteCode();
            if (leagueRepository.findByInviteCode(code).isEmpty()) {
                return code;
            }
        }
        throw new IllegalStateException("Could not generate an unused invite code");
    }

    private static String randomInviteCode() {
        StringBuilder sb = new StringBuilder(INVITE_CODE_LENGTH);
        for (int i = 0; i < INVITE_CODE_LENGTH; i++) {
            sb.append(INVITE_CODE_ALPHABET[INVITE_CODE_RANDOM.nextInt(INVITE_CODE_ALPHABET.length)]);
        }
        return sb.toString();
    }

    /**
     * Members of a league, with usernames resolved from the auth domain (#163).
     *
     * A PRIVATE league's roster is visible only to its members; a PUBLIC league's
     * is visible to anyone signed in, matching how listPublicLeagues already
     * exposes public leagues.
     */
    public List<LeagueMemberResponse> getMembers(UUID leagueId, UUID requesterId) {
        League league = leagueRepository.findById(leagueId)
            .orElseThrow(() -> new NoSuchElementException("League not found"));

        List<LeagueMember> members = memberRepository.findByLeagueId(leagueId);

        if (!"PUBLIC".equals(league.getVisibility())) {
            boolean requesterIsMember = members.stream()
                .anyMatch(m -> m.getUserId().equals(requesterId));
            if (!requesterIsMember) {
                throw new SecurityException("Only members can view a private league's roster");
            }
        }

        Map<UUID, String> usernames = auth
            .getUsers(members.stream().map(LeagueMember::getUserId).toList())
            .stream()
            .collect(Collectors.toMap(UserSummary::userId, UserSummary::username));

        return members.stream()
            .map(m -> new LeagueMemberResponse(
                m.getUserId(),
                // A member whose user row has gone is still a member of the league;
                // render them rather than dropping them from the roster silently.
                usernames.getOrDefault(m.getUserId(), "(unknown)"),
                m.getUserId().equals(league.getAdminUserId()),
                m.getJoinedAt()))
            .toList();
    }

    // ── LeagueDirectory: in-app contract for the scoring domain ──────────────
    // These replace GET /leagues/{id}/internal/members and .../internal/config,
    // which scoring-service called over HTTP but which were never implemented.

    @Override
    public List<LeagueMemberSnapshot> getMembers(UUID leagueId) {
        return memberRepository.findByLeagueId(leagueId).stream()
            .map(m -> new LeagueMemberSnapshot(m.getUserId(), m.getCatchUpPoints(), m.getJoinedAt()))
            .toList();
    }

    @Override
    @Transactional(readOnly = true)
    public java.util.Set<UUID> getLeagueIdsOfUsers(java.util.Collection<UUID> userIds) {
        return memberRepository.findByUserIdIn(userIds).stream()
            .map(LeagueMember::getLeagueId)
            .collect(Collectors.toSet());
    }

    @Override
    public java.util.Set<UUID> usersInOwnLeague(java.util.Collection<UUID> userIds) {
        return userIds.isEmpty() ? java.util.Set.of() : memberRepository.findUserIdsInOwnLeague(userIds);
    }

    @Override
    public Optional<LeagueScoringConfig> getEffectiveConfig(UUID leagueId, int season, int raceNumber) {
        return configRepository.findInForceAt(leagueId, season, raceNumber).stream().findFirst()
            .or(() -> configRepository.findTopByLeagueIdOrderByEffectiveFromSeasonAscEffectiveFromRaceAsc(leagueId))
            .map(c -> new LeagueScoringConfig(
                c.getPredictionDepth(),
                c.getExactPositionPoints(),
                c.getOffsetTiers(),
                c.getInRangePoints(),
                c.getBetMultiplier(),
                c.getActiveBets(),
                c.isSprintScoringEnabled(),
                c.getMaxStakePerBet(),
                c.isSeasonPicksEnabled(),
                c.getSeasonPickPoints()));
    }

    @Override
    @Transactional(readOnly = true)
    public Optional<String> getName(UUID leagueId) {
        return leagueRepository.findById(leagueId).map(League::getName);
    }

    @Override
    @Transactional
    public String resetName(UUID leagueId) {
        League league = leagueRepository.findById(leagueId).orElseThrow(() -> new NoSuchElementException("League not found"));
        if (league.isGlobal()) throw new NoSuchElementException("The global league keeps its name");
        league.setName(NeutralNames.next("League", name -> leagueRepository.findByName(name).isPresent()));
        return leagueRepository.save(league).getName();
    }
}
