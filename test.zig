const std = @import("std");
const CommonPartial = @import("common-partial/CommonPartial.zig");
const MatchHost = @import("match-host/MatchHost.zig");
const wire = @import("interface/wire.zig");

test {
    _ = @import("interface/constant.zig");
    _ = wire;
}

test "an advance is the same however it is sliced" {
    var whole: CommonPartial = .init();
    var sliced: CommonPartial = .init();
    const input: wire.Input = .{ .before = .{ 3, 1 }, .scale = 262_470, .key = .{ .forward = true } };
    whole.apply(input);
    sliced.apply(input);
    whole.advance(64);
    for (1..65) |quantum| {
        sliced.advance(@intCast(quantum));
    }
    try std.testing.expectEqual(wire.hash(whole.serialize()), wire.hash(sliced.serialize()));
}

test "a tick leaves one snapshot of its state" {
    var core: MatchHost = .init(16);
    var out: [wire.snapshot_limit]u8 = undefined;
    core.advance(15_999);
    try std.testing.expectEqual(null, core.take(&out));
    core.advance(16_000);
    const bytes = core.take(&out) orelse return error.Missing;
    const snapshot: wire.Snapshot = try wire.decode(wire.Snapshot, bytes[1..][0..wire.size(wire.Snapshot)]);
    try std.testing.expectEqual(core.state(), snapshot.state);
    try std.testing.expectEqual(null, core.take(&out));
}
