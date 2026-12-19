const std = @import("std");
const CommonPartial = @import("../common-partial/CommonPartial.zig");
const Target = @import("../common-partial/Target.zig");
const Constant = @import("../interface/constant.zig");
const wire = @import("../interface/wire.zig");

const constant = Constant.constant;
const cap = constant.rewind.cap;
const tick_limit = wire.decision_limit * constant.weapon.cooldown;
const ahead = constant.knob.latency.most * std.time.us_per_ms / 2 / constant.quantum + std.mem.max(u32, constant.knob.tick.value);
const input_limit = 4096;
const snapshot_limit = 512;
const Self = @This();

comptime {
    std.debug.assert(input_limit > 2 * (tick_limit + ahead + wire.batch_limit));
    std.debug.assert(snapshot_limit > cap + 1);
}

const Held = struct { quantum: ?u64 = null, input: wire.Input = .{} };

const Issued = struct {
    snapshot: wire.Snapshot,
    decision: [wire.decision_limit]wire.Decision = undefined,
};

player: CommonPartial,
target: Target,
history: [cap + 1][2]i64,
input: [input_limit]Held,
issued: [snapshot_limit]Issued,
quantum: u32,
tick: u32,
next: u32,
id: u32,
taken: u32,
held: u32,
slack: i32,
echo: wire.Echo,
dropped: wire.Dropped,

pub fn init(tick: u32) Self {
    if (!allowed(tick)) {
        @panic("no such tick");
    }
    const player: CommonPartial = .init();
    const target: Target = .init();
    var self: Self = .{
        .player = player,
        .target = target,
        .history = @splat(target.position()),
        .input = @splat(.{}),
        .issued = undefined,
        .quantum = 0,
        .tick = tick,
        .next = tick,
        .id = 0,
        .taken = 0,
        .held = 0,
        .slack = std.math.maxInt(i32),
        .echo = .{ .sent = 0, .received = 0, .time = 0 },
        .dropped = .{ .duplicate = 0, .late = 0, .refused = 0 },
    };
    self.issued[0] = .{ .snapshot = self.snapshot(0, 0) };
    return self;
}

pub fn receive(self: *Self, time: u64, bytes: []const u8) wire.Malformed!void {
    const message: wire.Message = try wire.parse(bytes);
    self.run(time -| 1, time);
    switch (message) {
        .batch => |batch| {
            if (batch.head.acknowledged > self.id) {
                self.dropped.refused +|= batch.head.count;
                return;
            }
            if (batch.head.sent >= self.echo.sent) {
                self.echo.sent = batch.head.sent;
                self.echo.received = time;
            }
            for (0..batch.head.count) |index| {
                self.hold(time, batch.head, @as(u64, batch.head.first) + index, try wire.Message.at(batch.input, index));
            }
        },
        .setting => |setting| {
            if (!allowed(setting.tick)) {
                return error.Malformed;
            }
            self.tick = setting.tick;
        },
    }
}

pub fn advance(self: *Self, time: u64) void {
    self.run(time, time);
}

pub fn take(self: *Self, out: *[wire.snapshot_limit]u8) ?[]const u8 {
    if (self.taken == self.id) {
        return null;
    }
    self.taken = @max(self.taken + 1, self.oldest());
    const issued = self.at(self.taken);
    return wire.writeSnapshot(issued.snapshot, issued.decision[0..issued.snapshot.count], out);
}

pub fn state(self: *const Self) wire.State {
    return self.player.serialize();
}

fn allowed(tick: u32) bool {
    return tick > 0 and tick <= tick_limit;
}

fn oldest(self: *const Self) u32 {
    return self.id -| (snapshot_limit - 1);
}

fn at(self: *const Self, id: u32) *const Issued {
    return &self.issued[id % snapshot_limit];
}

fn hold(self: *Self, time: u64, batch: wire.Batch, quantum: u64, input: wire.Input) void {
    const slot = &self.input[@intCast(quantum % input_limit)];
    if (slot.quantum == quantum) {
        self.dropped.duplicate +|= 1;
        return;
    }
    if (!self.possible(input.view, batch.acknowledged)) {
        self.dropped.refused +|= 1;
        return;
    }
    const early = @as(i64, @intCast(self.simulated(quantum) * constant.quantum)) -| @as(i64, @intCast(time));
    self.slack = @intCast(std.math.clamp(early, std.math.minInt(i32), self.slack));
    if (quantum <= self.quantum) {
        self.dropped.late +|= 1;
        return;
    }
    if (batch.first > time / constant.quantum + ahead) {
        self.dropped.refused +|= 1;
        return;
    }
    slot.* = .{ .quantum = quantum, .input = input };
    self.held = @max(self.held, @as(u32, @intCast(quantum)));
}

fn possible(self: *const Self, view: wire.View, acknowledged: u32) bool {
    if (view.snapshot > acknowledged) {
        return false;
    }
    if (view.elapsed == 0 or view.snapshot < self.oldest()) {
        return true;
    }
    if (view.snapshot == acknowledged) {
        return false;
    }
    const from = self.at(view.snapshot).snapshot;
    const to = self.at(view.snapshot + 1).snapshot;
    return view.elapsed <= (from.interval + to.interval * constant.interpolation.extrapolation) * constant.quantum;
}

fn simulated(self: *const Self, quantum: u64) u64 {
    if (quantum > self.next) {
        return self.next + std.mem.alignForwardAnyAlign(u64, quantum - self.next, self.tick);
    }
    if (quantum > self.quantum) {
        return self.next;
    }
    var id = self.id;
    while (id > self.oldest() and self.at(id - 1).snapshot.state.quantum >= quantum) {
        id -= 1;
    }
    return self.at(id).snapshot.state.quantum;
}

fn run(self: *Self, due: u64, time: u64) void {
    while (@as(u64, self.next) * constant.quantum <= due) {
        self.simulate(time);
    }
}

fn simulate(self: *Self, time: u64) void {
    var shot: [wire.decision_limit]wire.Shot = undefined;
    var count: u32 = 0;
    while (self.quantum < self.next) {
        self.quantum += 1;
        const slot = &self.input[self.quantum % input_limit];
        if (slot.quantum == self.quantum) {
            self.player.apply(slot.input);
        }
        self.player.advance(self.quantum);
        self.target.advance();
        self.history[self.quantum % self.history.len] = self.target.position();
        if (self.player.fired()) |fired| {
            shot[count] = fired;
            count += 1;
        }
    }
    self.echo.time = time;
    self.next += self.tick;
    var issued: Issued = .{ .snapshot = self.snapshot(self.id + 1, count) };
    for (shot[0..count], issued.decision[0..count]) |fired, *decision| {
        decision.* = self.decide(fired);
    }
    self.id += 1;
    self.issued[self.id % snapshot_limit] = issued;
    self.slack = std.math.maxInt(i32);
}

fn snapshot(self: *const Self, id: u32, count: u32) wire.Snapshot {
    return .{
        .id = id,
        .interval = self.next - self.quantum,
        .state = self.player.serialize(),
        .target = self.target.position(),
        .held = self.held,
        .slack = self.slack,
        .echo = self.echo,
        .dropped = self.dropped,
        .count = count,
    };
}

fn decide(self: *const Self, shot: wire.Shot) wire.Decision {
    const view: wire.View = if (shot.view.snapshot < self.oldest()) .{ .snapshot = self.oldest() } else shot.view;
    const from = self.at(view.snapshot).snapshot;
    const asked = (self.quantum - from.state.quantum) * constant.quantum - view.elapsed;
    const target = if (asked > cap * constant.quantum)
        self.history[(self.quantum - cap) % self.history.len]
    else if (view.elapsed == 0)
        from.target
    else
        wire.interpolate(from.target, self.at(view.snapshot + 1).snapshot.target, view.elapsed, from.interval * constant.quantum);
    return .{
        .shot = shot.id,
        .quantum = shot.quantum,
        .hit = CommonPartial.evaluate(shot.ray, target),
        .asked = asked,
        .granted = @min(asked, cap * constant.quantum),
        .target = target,
    };
}
