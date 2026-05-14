{
  inputs = {
    nixpkgs.url = "github:NixOS/nixpkgs/nixos-unstable";
    rust-overlay = {
      url = "github:oxalica/rust-overlay";
      inputs.nixpkgs.follows = "nixpkgs";
    };
  };

  outputs = { self, nixpkgs, rust-overlay }: {
    devShells.x86_64-linux.default =
      let
        pkgs = import nixpkgs {
          system = "x86_64-linux";
          overlays = [ rust-overlay.overlays.default ];
        };
      in
      pkgs.mkShell {
        # Build tools — go into PATH
        nativeBuildInputs = with pkgs; [
          rust-bin.stable.latest.default
          cargo-tauri
          nodejs_22
          yarn
          pkg-config
        ];

        # Native libs — nix auto-adds their .pc files to PKG_CONFIG_PATH
        buildInputs = with pkgs; [
          openssl
          webkitgtk_4_1
          gtk3
          glib
          cairo
          pango
          atk
          gdk-pixbuf
          libsoup_3
          glib-networking
          librsvg
          libayatana-appindicator
          xdotool
        ];

        shellHook = ''
          export WEBKIT_DISABLE_DMABUF_RENDERER=1
          export GIO_EXTRA_MODULES="${pkgs.glib-networking}/lib/gio/modules"
          # Hint Mesa to expose a higher GL version for better WebGL performance on Intel GPU
          export MESA_GL_VERSION_OVERRIDE=4.1
          export MESA_GLSL_VERSION_OVERRIDE=410
        '';
      };
  };
}
