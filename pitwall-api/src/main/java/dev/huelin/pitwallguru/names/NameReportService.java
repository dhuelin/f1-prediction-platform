package dev.huelin.pitwallguru.names;

import dev.huelin.pitwallguru.auth.api.AuthDirectory;
import dev.huelin.pitwallguru.auth.api.UserDeletedEvent;
import dev.huelin.pitwallguru.auth.api.UserSummary;
import dev.huelin.pitwallguru.auth.service.AuthMailer;
import dev.huelin.pitwallguru.league.api.LeagueDirectory;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.event.EventListener;
import org.springframework.http.HttpStatus;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.server.ResponseStatusException;

import java.sql.Timestamp;
import java.time.Instant;
import java.util.List;
import java.util.NoSuchElementException;
import java.util.Optional;
import java.util.UUID;

/**
 * Reported player and league names (#387): players report them, the owner resets
 * or keeps them. A mail tells support about new ones; until there is a mail server
 * they wait in the database and on the owner's page.
 */
@Service
public class NameReportService {

    private static final Logger log = LoggerFactory.getLogger(NameReportService.class);

    /** Open reports one player can have: enough for anyone who means it. */
    static final int MAX_OPEN_PER_PLAYER = 20;

    /** One reported name, however many players reported it. */
    public record ReportedName(NameKind kind, UUID id, String name, String reportedAs, int reports, Instant firstReportedAt) {}

    private final JdbcTemplate jdbc;
    private final AuthDirectory players;
    private final LeagueDirectory leagues;
    private final AuthMailer mailer;

    public NameReportService(JdbcTemplate jdbc, AuthDirectory players, LeagueDirectory leagues, AuthMailer mailer) {
        this.jdbc = jdbc;
        this.players = players;
        this.leagues = leagues;
        this.mailer = mailer;
    }

    @Transactional
    public void report(UUID reporter, NameKind kind, UUID id) {
        // The same answer for a private league as for none, so ids can't be probed.
        if (kind == NameKind.LEAGUE && !leagues.canView(id, reporter)) throw new NoSuchElementException("Not found");
        String name = nameOf(kind, id).orElseThrow(() -> new NoSuchElementException("Not found"));
        Integer open = jdbc.queryForObject("SELECT count(*) FROM name_reports WHERE reporter_id = ?", Integer.class, reporter);
        if (open != null && open >= MAX_OPEN_PER_PLAYER) {
            throw new ResponseStatusException(HttpStatus.TOO_MANY_REQUESTS, "Too many reports. Please write to support instead.");
        }
        // Reporting the same name again changes nothing, and mails nobody.
        int added = jdbc.update("""
            INSERT INTO name_reports (id, kind, target_id, name, reporter_id, created_at)
            VALUES (?, ?, ?, ?, ?, ?) ON CONFLICT (kind, target_id, reporter_id) DO NOTHING
            """, UUID.randomUUID(), kind.name(), id, name, reporter, Timestamp.from(Instant.now()));
        if (added > 0) {
            log.info("Name of {} {} reported", kind, id);
        }
    }

    /** One mail for all new reports, so a burst of them can neither flood the inbox nor go unnoticed. */
    @Scheduled(initialDelay = 60_000, fixedDelay = 600_000)
    @Transactional
    public void mailNewReports() {
        if (!mailer.isConfigured()) return;
        // Only these rows are marked: a report that arrives meanwhile gets the next mail.
        List<UUID> fresh = jdbc.queryForList("SELECT id FROM name_reports WHERE NOT mailed FOR UPDATE", UUID.class);
        if (fresh.isEmpty() || !mailer.sendNameReports(fresh.size())) return;
        fresh.forEach(id -> jdbc.update("UPDATE name_reports SET mailed = TRUE WHERE id = ?", id));
    }

    /** Open reports, the most reported first. */
    @Transactional(readOnly = true)
    public List<ReportedName> open() {
        return jdbc.query("""
            SELECT kind, target_id, min(name) AS name, count(*) AS reports, min(created_at) AS first_at
            FROM name_reports GROUP BY kind, target_id ORDER BY reports DESC, first_at
            """, (rs, i) -> {
                NameKind kind = NameKind.valueOf(rs.getString("kind"));
                UUID id = rs.getObject("target_id", UUID.class);
                String reportedAs = rs.getString("name");
                // The league may be gone by now; its report goes with "keep".
                return new ReportedName(kind, id, nameOf(kind, id).orElse(null), reportedAs,
                    rs.getInt("reports"), rs.getTimestamp("first_at").toInstant());
            });
    }

    /** Replaces the name with a neutral one and closes its reports. Returns the new name. */
    @Transactional
    public String reset(NameKind kind, UUID id) {
        String name = kind == NameKind.PLAYER ? players.resetUsername(id) : leagues.resetName(id);
        close(kind, id);
        log.info("Name of {} {} reset by the owner", kind, id);
        return name;
    }

    /** The name is fine: closes its reports. */
    @Transactional
    public void keep(NameKind kind, UUID id) {
        close(kind, id);
    }

    /** Reports by a deleted account go with its row; these are the ones about it. */
    @EventListener
    public void onUserDeleted(UserDeletedEvent event) {
        close(NameKind.PLAYER, event.userId());
    }

    private void close(NameKind kind, UUID id) {
        jdbc.update("DELETE FROM name_reports WHERE kind = ? AND target_id = ?", kind.name(), id);
    }

    private Optional<String> nameOf(NameKind kind, UUID id) {
        return kind == NameKind.PLAYER
            ? players.getUsers(List.of(id)).stream().map(UserSummary::username).findFirst()
            : leagues.getName(id);
    }
}
