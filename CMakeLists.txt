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

add_library(chesscore STATIC
  core/attacks.cpp
  core/game.cpp
  core/movegen.cpp
  core/position.cpp
)
target_include_directories(chesscore PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})

add_library(chessengines STATIC
  engines/alphabeta.cpp
  engines/eval_classic.cpp
  engines/registry.cpp
  engines/simple_engines.cpp
)
target_link_libraries(chessengines PUBLIC chesscore)

if(NOT EMSCRIPTEN)
  add_executable(chess_cli cli/main.cpp)
  target_link_libraries(chess_cli PRIVATE chessengines)

  enable_testing()
  add_executable(test_core tests/test_core.cpp)
  target_link_libraries(test_core PRIVATE chesscore)
  add_test(NAME core COMMAND test_core)

  add_executable(test_engines tests/test_engines.cpp)
  target_link_libraries(test_engines PRIVATE chessengines)
  add_test(NAME engines COMMAND test_engines)
endif()
