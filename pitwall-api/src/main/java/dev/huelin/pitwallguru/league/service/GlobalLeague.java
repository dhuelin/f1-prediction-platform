package dev.huelin.pitwallguru.league.service;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.auth.api.UserRegisteredEvent;
import dev.huelin.pitwallguru.league.model.League;
import dev.huelin.pitwallguru.league.model.RuleSet;
import dev.huelin.pitwallguru.league.model.ScoringConfig;
import dev.huelin.pitwallguru.league.repository.LeagueMemberRepository;
import dev.huelin.pitwallguru.league.repository.LeagueRepository;
import dev.huelin.pitwallguru.league.repository.ScoringConfigRepository;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.context.event.ApplicationReadyEvent;
import org.springframework.context.event.EventListener;
import org.springframework.stereotype.Component;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.TransactionDefinition;
import org.springframework.transaction.event.TransactionalEventListener;
import org.springframework.transaction.support.TransactionTemplate;

import java.time.Clock;
import java.time.Year;
import java.util.Optional;
import java.util.UUID;

/**
 * The league every player is in (#316). A player who signs up alone would
 * otherwise score nothing: a prediction only earns points in a league.
 *
 * Public, Classic rules, and owned by nobody (the nil UUID), so nobody can
 * change its rules or remove a player, and nobody can leave it (a rejoin would
 * reset a weak score to the league average). Created at startup with every existing account added; each
 * new account joins once its sign-up has committed. A failed join is logged and
 * never fails the sign-up.
 */
@Component
public class GlobalLeague {

    static final String NAME = "Pitwall Guru Global";
    static final String FALLBACK_NAME = "Pitwall Guru Global League";
    /** Admin of the global league: no account has this id. */
    public static final UUID NO_ADMIN = new UUID(0L, 0L);

    private static final Logger log = LoggerFactory.getLogger(GlobalLeague.class);

    private final boolean enabled;
    private final LeagueRepository leagues;
    private final LeagueMemberRepository members;
    private final ScoringConfigRepository configs;
    private final LeagueService leagueService;
    private final AuthDirectory auth;
    private final TransactionTemplate newTransaction;

    @Autowired(required = false)
    private Clock clock = Clock.systemUTC();

    public GlobalLeague(@Value("${pitwall.global-league.enabled:true}") boolean enabled,
                        LeagueRepository leagues,
                        LeagueMemberRepository members,
                        ScoringConfigRepository configs,
                        LeagueService leagueService,
                        AuthDirectory auth,
                        PlatformTransactionManager transactions) {
        this.enabled = enabled;
        this.leagues = leagues;
        this.members = members;
        this.configs = configs;
        this.leagueService = leagueService;
        this.auth = auth;
        this.newTransaction = new TransactionTemplate(transactions);
        this.newTransaction.setPropagationBehavior(TransactionDefinition.PROPAGATION_REQUIRES_NEW);
    }

    /** Create the league if it is missing and add every account not in it yet. */
    @EventListener(ApplicationReadyEvent.class)
    public void onStartup() {
        if (!enabled) return;
        UUID leagueId;
        try {
            leagueId = newTransaction.execute(status -> ensureExists().getId());
        } catch (RuntimeException e) {
            // Never stop the app over it: sign-ups still work, the league comes next start.
            log.error("Could not create the global league", e);
            return;
        }
        int added = 0;
        for (UUID userId : auth.allUserIds()) {
            if (join(leagueId, userId)) added++;
        }
        if (added > 0) log.info("Added {} players to the global league", added);
    }

    /** After the sign-up commits, so the account exists and a failure here can't undo it. */
    @TransactionalEventListener(fallbackExecution = true)
    public void onRegistered(UserRegisteredEvent event) {
        if (!enabled) return;
        Optional<League> global = leagues.findFirstByGlobalTrue();
        if (global.isEmpty()) {
            log.warn("No global league yet; user {} joins it at the next startup", event.userId());
            return;
        }
        join(global.get().getId(), event.userId());
    }

    /** True when the player was added; false when already in it or the join failed. */
    private boolean join(UUID leagueId, UUID userId) {
        try {
            Boolean added = newTransaction.execute(status -> {
                if (members.findByLeagueIdAndUserId(leagueId, userId).isPresent()) return false;
                leagueService.joinLeague(userId, leagueId, null);
                return true;
            });
            return Boolean.TRUE.equals(added);
        } catch (RuntimeException e) {
            log.warn("Could not add user {} to the global league", userId, e);
            return false;
        }
    }

    League ensureExists() {
        return leagues.findFirstByGlobalTrue().orElseGet(() -> {
            League league = new League();
            league.setName(leagues.findByName(NAME).isPresent() ? FALLBACK_NAME : NAME);
            league.setVisibility("PUBLIC");
            league.setAdminUserId(NO_ADMIN);
            league.setGlobal(true);
            League saved = leagues.save(league);

            ScoringConfig config = new ScoringConfig();
            config.setLeagueId(saved.getId());
            config.setEffectiveFromSeason(Year.now(clock).getValue());
            RuleSet.CLASSIC.applyTo(config);
            configs.save(config);
            log.info("Created the global league {}", saved.getId());
            return saved;
        });
    }
}
