import 'package:flutter/foundation.dart';

const _fromBuild = String.fromEnvironment('API_BASE_URL');

String get defaultApiBaseUrl {
  if (_fromBuild.isNotEmpty) return _fromBuild;
  return switch (defaultTargetPlatform) {
    TargetPlatform.android => 'http://10.0.2.2:3000/api/v1',
    _ => 'http://127.0.0.1:3000/api/v1',
  };
}
