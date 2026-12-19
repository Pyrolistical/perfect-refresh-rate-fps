const std = @import("std");
const constant = @import("interface/constant.zig").constant;

pub fn build(b: *std.Build) void {
    const json = std.json.Stringify.valueAlloc(b.allocator, constant, .{}) catch @panic("out of memory");

    const tests = b.addTest(.{
        .root_module = b.createModule(.{
            .root_source_file = b.path("test.zig"),
            .target = b.graph.host,
            .optimize = .debug,
        }),
    });
    b.step("test", "Run the host tests").dependOn(&b.addRunArtifact(tests).step);

    const site = b.step("site", "Write the static site into the prefix");
    inline for (.{ "common-partial", "match-host" }) |name| {
        const module = b.addExecutable(.{
            .name = name,
            .root_module = b.createModule(.{
                .root_source_file = b.path(name ++ "-module.zig"),
                .target = b.resolveTargetQuery(.{ .cpu_arch = .wasm32, .os_tag = .freestanding }),
                .optimize = .fast,
                .strip = true,
            }),
        });
        module.entry = .disabled;
        module.rdynamic = true;
        site.dependOn(&b.addInstallFileWithDir(module.getEmittedBin(), .prefix, name ++ ".wasm").step);
    }

    inline for (.{ .{ "client/index.html", "[name]" }, .{ "match-host/worker/index.ts", "match-host-worker" }, .{ "client/shell/overlay-worker/index.ts", "overlay-worker" } }) |entry| {
        const bundle = b.addSystemCommand(&.{ "bun", "build", "--target=browser", "--minify", "--entry-naming=" ++ entry[1] ++ ".[ext]", "--asset-naming=[name].[ext]", "--chunk-naming=[name].[ext]" });
        bundle.addArgs(&.{ "--define", b.fmt("CONSTANT={s}", .{json}) });
        bundle.addFileArg(b.path(entry[0]));
        const out = bundle.addPrefixedOutputDirectoryArg("--outdir=", "bundle");
        bundle.has_side_effects = true;
        site.dependOn(&b.addInstallDirectory(.{ .source_dir = out, .install_dir = .prefix, .install_subdir = "" }).step);
    }

    const file = b.addWriteFiles().add("constant.json", json);
    const install = b.addInstallFileWithDir(file, .prefix, "constant.json");
    b.step("constant", "Write every constant as JSON into the prefix").dependOn(&install.step);
    site.dependOn(&install.step);
}
