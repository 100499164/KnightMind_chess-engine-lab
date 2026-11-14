# Convierte un fichero binario en un array C++ para embeberlo en el ejecutable.
# Uso: cmake -DINPUT=red.bin -DOUTPUT=red.cpp -DSYMBOL=kNombre -P embed.cmake
file(READ "${INPUT}" hex HEX)
string(LENGTH "${hex}" len)
math(EXPR size "${len} / 2")
string(REGEX REPLACE "([0-9a-f][0-9a-f])" "0x\\1," bytes "${hex}")
file(WRITE "${OUTPUT}"
  "// Generado automáticamente a partir de ${INPUT}. No editar.\n"
  "#include <cstddef>\n#include <cstdint>\n"
  "extern const uint8_t ${SYMBOL}[] = {${bytes}};\n"
  "extern const std::size_t ${SYMBOL}Size = ${size};\n")
