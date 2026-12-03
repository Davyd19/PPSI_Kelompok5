import 'dart:convert';
import 'dart:io';
import 'package:flutter/services.dart';
import 'package:flutter_test/flutter_test.dart';

Future<void> loadUiTestFonts() async {
  TestWidgetsFlutterBinding.ensureInitialized();
  final config = File('.dart_tool/package_config.json').absolute;
  if (!await config.exists()) return;

  final decoded = jsonDecode(await config.readAsString());
  if (decoded is! Map<String, dynamic>) return;
  final packages = (decoded['packages'] as List?)?.cast<Map<String, dynamic>>();
  if (packages == null) return;

  final flutter = packages.where((p) => p['name'] == 'flutter').firstOrNull;
  if (flutter == null || flutter['rootUri'] is! String) return;

  final root = Directory.fromUri(
    config.uri.resolve(flutter['rootUri'] as String),
  ).uri;
  final fontsDir = Directory.fromUri(
    root.resolve('../../bin/cache/artifacts/material_fonts/'),
  );
  if (!await fontsDir.exists()) return;

  final filesByLowerName = <String, File>{
    for (final entity in fontsDir.listSync().whereType<File>())
      entity.uri.pathSegments.last.toLowerCase(): entity,
  };

  for (final entry in {
    'Roboto': ['roboto-regular.ttf', 'roboto-bold.ttf'],
    'MaterialIcons': ['materialicons-regular.otf'],
  }.entries) {
    final loader = FontLoader(entry.key);
    var hasFont = false;
    for (final name in entry.value) {
      final file = filesByLowerName[name.toLowerCase()];
      if (file != null) {
        loader.addFont(
          Future.value(ByteData.sublistView(await file.readAsBytes())),
        );
        hasFont = true;
      }
    }
    if (hasFont) {
      await loader.load();
    }
  }
}
