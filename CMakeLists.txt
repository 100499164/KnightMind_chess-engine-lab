cmake_minimum_required(VERSION 3.20)
project(ChessEngine LANGUAGES CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)

if(NOT CMAKE_BUILD_TYPE AND NOT CMAKE_CONFIGURATION_TYPES)
  set(CMAKE_BUILD_TYPE Release CACHE STRING "" FORCE)
endif()

if(MSVC)
  add_compile_options(/W4 /permissive- /utf-8)
else()
  add_compile_options(-Wall -Wextra -Wpedantic)
endif()

# Instrucciones vectoriales del procesador local (AVX2...) para las herramientas nativas
option(CHESS_NATIVE "Compilar con -march=native" ON)
if(CHESS_NATIVE AND NOT EMSCRIPTEN AND NOT MSVC)
  include(CheckCXXCompilerFlag)
  check_cxx_compiler_flag(-march=native HAS_MARCH_NATIVE)
  if(HAS_MARCH_NATIVE)
    add_compile_options(-march=native)
  endif()
endif()

# Ejecutables autocontenidos en Windows con MinGW (sin depender de DLLs del compilador)
if(MINGW)
  add_link_options(-static)
endif()

add_library(chesscore STATIC
  core/attacks.cpp
  core/game.cpp
  core/movegen.cpp
  core/position.cpp
)
target_include_directories(chesscore PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

# La red NNUE se embebe en el binario como un array de bytes generado en tiempo de compilación
set(NNUE_FILE ${CMAKE_CURRENT_SOURCE_DIR}/nets/default.nnue CACHE FILEPATH "Red NNUE embebida")
set(NNUE_CPP ${CMAKE_CURRENT_BINARY_DIR}/generated/default_nnue.cpp)
add_custom_command(
  OUTPUT ${NNUE_CPP}
  COMMAND ${CMAKE_COMMAND} -DINPUT=${NNUE_FILE} -DOUTPUT=${NNUE_CPP} -DSYMBOL=kDefaultNnue
          -P ${CMAKE_CURRENT_SOURCE_DIR}/cmake/embed.cmake
  DEPENDS ${NNUE_FILE} ${CMAKE_CURRENT_SOURCE_DIR}/cmake/embed.cmake
  COMMENT "Embebiendo la red NNUE")

set(AZ_FILE ${CMAKE_CURRENT_SOURCE_DIR}/nets/default.az CACHE FILEPATH "Red de política y valor embebida")
set(AZ_CPP ${CMAKE_CURRENT_BINARY_DIR}/generated/default_az.cpp)
add_custom_command(
  OUTPUT ${AZ_CPP}
  COMMAND ${CMAKE_COMMAND} -DINPUT=${AZ_FILE} -DOUTPUT=${AZ_CPP} -DSYMBOL=kDefaultAz
          -P ${CMAKE_CURRENT_SOURCE_DIR}/cmake/embed.cmake
  DEPENDS ${AZ_FILE} ${CMAKE_CURRENT_SOURCE_DIR}/cmake/embed.cmake
  COMMENT "Embebiendo la red de política y valor")

# Genoma de la evaluación evolutiva (texto "nombre valor"), generado por `chess_cli evolve`
set(EVOLVED_FILE ${CMAKE_CURRENT_SOURCE_DIR}/nets/evolved.txt CACHE FILEPATH "Genoma evolutivo embebido")
set(EVOLVED_CPP ${CMAKE_CURRENT_BINARY_DIR}/generated/evolved.cpp)
add_custom_command(
  OUTPUT ${EVOLVED_CPP}
  COMMAND ${CMAKE_COMMAND} -DINPUT=${EVOLVED_FILE} -DOUTPUT=${EVOLVED_CPP} -DSYMBOL=kDefaultEvolved
          -P ${CMAKE_CURRENT_SOURCE_DIR}/cmake/embed.cmake
  DEPENDS ${EVOLVED_FILE} ${CMAKE_CURRENT_SOURCE_DIR}/cmake/embed.cmake
  COMMENT "Embebiendo el genoma evolutivo")

add_library(chessengines STATIC
  engines/alphabeta.cpp
  engines/alphazero.cpp
  engines/analysis.cpp
  engines/eval_classic.cpp
  engines/evolved.cpp
  engines/explain.cpp
  engines/mcts.cpp
  engines/nnue_engine.cpp
  engines/pns.cpp
  engines/policy_engine.cpp
  nn/nnue.cpp
  nn/resnet.cpp
  ${NNUE_CPP}
  ${AZ_CPP}
  ${EVOLVED_CPP}
  engines/registry.cpp
  engines/simple_engines.cpp
)
target_link_libraries(chessengines PUBLIC chesscore)

# SIMD de 128 bits en WebAssembly: acelera mucho la inferencia de las redes
if(EMSCRIPTEN)
  target_compile_options(chesscore PUBLIC -msimd128)
endif()

if(EMSCRIPTEN)
  # Módulo WebAssembly para la web: se genera directamente dentro de web/src/wasm
  add_executable(chess_wasm bindings/wasm_api.cpp)
  target_link_libraries(chess_wasm PRIVATE chessengines)
  set_target_properties(chess_wasm PROPERTIES
    OUTPUT_NAME chess
    RUNTIME_OUTPUT_DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR}/web/src/wasm)
  target_link_options(chess_wasm PRIVATE
    -lembind
    -sMODULARIZE=1
    -sEXPORT_ES6=1
    -sEXPORT_NAME=createChessModule
    -sENVIRONMENT=web,worker
    -sALLOW_MEMORY_GROWTH=1
    -sSTACK_SIZE=4MB
    -sFILESYSTEM=0)

  # Módulo ligero solo con las reglas, para el hilo principal (sin motores ni redes)
  add_executable(chess_rules_wasm bindings/wasm_api.cpp)
  target_compile_definitions(chess_rules_wasm PRIVATE CHESS_RULES_ONLY)
  target_link_libraries(chess_rules_wasm PRIVATE chesscore)
  set_target_properties(chess_rules_wasm PROPERTIES
    OUTPUT_NAME chess_rules
    RUNTIME_OUTPUT_DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR}/web/src/wasm)
  target_link_options(chess_rules_wasm PRIVATE
    -lembind
    -sMODULARIZE=1
    -sEXPORT_ES6=1
    -sEXPORT_NAME=createRulesModule
    -sENVIRONMENT=web
    -sALLOW_MEMORY_GROWTH=1
    -sFILESYSTEM=0)
endif()

if(NOT EMSCRIPTEN)
  find_package(Threads REQUIRED)
  add_executable(chess_cli cli/main.cpp cli/arena.cpp cli/calibrate.cpp cli/datagen.cpp cli/evolve.cpp cli/puzzles.cpp cli/tournament.cpp)
  target_link_libraries(chess_cli PRIVATE chessengines Threads::Threads)

  enable_testing()
  add_executable(test_core tests/test_core.cpp)
  target_link_libraries(test_core PRIVATE chesscore)
  add_test(NAME core COMMAND test_core)

  add_executable(test_engines tests/test_engines.cpp)
  target_link_libraries(test_engines PRIVATE chessengines)
  add_test(NAME engines COMMAND test_engines)
endif()
